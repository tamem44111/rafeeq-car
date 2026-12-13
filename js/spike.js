// One-off checks with the real OBD plug (plan Task 1). Every step is logged on screen;
// "Copy report" gathers the answers for docs/spike-report.md. Read-only: the app's own guard
// (allowedCommand) refuses anything else, and 04 (clear codes) is never sent from here.

import { allowedCommand } from './elm.js';

const SERVICES = [0xFFF0, 0xFFE0, 0x18F0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
const PROPS = ['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'];
const $ = (id) => document.getElementById(id);

const report = {
  when: new Date().toISOString().slice(0, 10),
  browser: navigator.userAgent,
  plug: null, services: [], write: null, notify: null,
  protocol: null, supported: [], answers: {}, checks: {}, arabicVoices: [],
};
let device = null, writeCh = null, buffer = '', waiting = null, hiddenAt = 0;

function log(text) {
  const line = document.createElement('div');
  line.textContent = new Date().toLocaleTimeString('en-GB') + '  ' + text;
  $('log').prepend(line);
}

function mark(check, ok) {
  report.checks[check] = ok;
  const el = document.querySelector(`[data-check="${check}"] .state`);
  if (el) el.textContent = ok ? 'YES' : 'NO';
  log(`${check}: ${ok ? 'yes' : 'no'}`);
}

function safely(fn) {
  return async (...args) => {
    try { await fn(...args); } catch (e) { log('Error: ' + (e && e.message ? e.message : e)); }
  };
}

// ---- 1. Connect ----

function propsOf(ch) { return PROPS.filter((p) => ch.properties && ch.properties[p]); }

async function connect() {
  if (!navigator.bluetooth) { log('No Bluetooth in this browser: open this page in Bluefy.'); return; }
  device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
  report.plug = device.name || '(no name)';
  log('Picked: ' + report.plug);
  device.addEventListener('gattserverdisconnected', () => log('Plug disconnected'));
  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  let pick = null;
  for (const s of services) {
    const chars = await s.getCharacteristics().catch(() => []);
    const list = chars.map((c) => ({ uuid: c.uuid, props: propsOf(c), ch: c }));
    report.services.push({ uuid: s.uuid, characteristics: list.map(({ uuid, props }) => ({ uuid, props })) });
    log(`Service ${s.uuid}: ` + list.map((c) => `${c.uuid} [${c.props.join(',')}]`).join('; '));
    const w = list.find((c) => c.props.includes('write') || c.props.includes('writeWithoutResponse'));
    const n = list.find((c) => c.props.includes('notify') || c.props.includes('indicate'));
    if (!pick && w && n) pick = { w, n };
  }
  if (!pick) { log('No service with both a write and a notify characteristic.'); return; }
  writeCh = pick.w.ch;
  report.write = pick.w.uuid;
  report.notify = pick.n.uuid;
  pick.n.ch.addEventListener('characteristicvaluechanged', (e) => onData(new TextDecoder().decode(e.target.value)));
  await pick.n.ch.startNotifications();
  log(`Using write ${report.write}, notify ${report.notify}`);
}

// ---- 2. ELM327 ----

function onData(chunk) {
  buffer += chunk;
  if (buffer.includes('>') && waiting) waiting(buffer);
}

async function write(text) {
  const bytes = new TextEncoder().encode(text + '\r');
  for (let i = 0; i < bytes.length; i += 20) {
    const part = bytes.slice(i, i + 20);
    if (writeCh.properties.writeWithoutResponse && writeCh.writeValueWithoutResponse) await writeCh.writeValueWithoutResponse(part);
    else if (writeCh.writeValueWithResponse) await writeCh.writeValueWithResponse(part);
    else await writeCh.writeValue(part);
  }
}

function send(cmd, timeoutMs = 3000) {
  if (!allowedCommand(cmd) || cmd === '04') return Promise.resolve({ raw: 'BLOCKED', timeout: false });
  buffer = '';
  const answer = new Promise((resolve) => {
    const timer = setTimeout(() => { waiting = null; resolve({ raw: buffer, timeout: true }); }, timeoutMs);
    waiting = (text) => { clearTimeout(timer); waiting = null; resolve({ raw: text, timeout: false }); };
  });
  return write(cmd).then(() => answer);
}

const visible = (raw) => raw.replace(/\r/g, '\\r').replace(/\n/g, '\\n');

async function ask(cmd, timeoutMs, { hide = false } = {}) {
  const a = await send(cmd, timeoutMs);
  if (!hide) report.answers[cmd] = (a.timeout ? 'TIMEOUT ' : '') + visible(a.raw);
  log(`${cmd} → ${hide ? '(hidden)' : visible(a.raw)}${a.timeout ? '  [no ">" in time]' : ''}`);
  return a.raw;
}

/** The PIDs a mode-01 bitmap answer says are supported, from every ECU that answered. */
function bitmap(raw, base) {
  const pid = base.toString(16).toUpperCase().padStart(2, '0');
  const re = new RegExp(`41\\s*${pid}\\s*([0-9A-F]{2})\\s*([0-9A-F]{2})\\s*([0-9A-F]{2})\\s*([0-9A-F]{2})`, 'g');
  const out = new Set();
  for (const m of raw.toUpperCase().matchAll(re)) {
    const bytes = m.slice(1, 5).map((h) => parseInt(h, 16));
    bytes.forEach((b, i) => { for (let bit = 0; bit < 8; bit++) if (b & (0x80 >> bit)) out.add(base + i * 8 + bit + 1); });
  }
  return [...out];
}

/** The last 4 characters of the VIN in a 0902 answer, or null. The full VIN never leaves this function. */
function vinTail(raw) {
  const hex = raw.toUpperCase().split(/[\r\n]+/)
    .map((l) => l.replace(/^\s*[0-9A-F]:\s*/, '').replace(/\s+/g, ''))
    .filter((l) => /^[0-9A-F]+$/.test(l) && l.length > 3).join('');
  const at = hex.indexOf('4902');
  if (at < 0) return null;
  let text = '';
  for (let i = at + 6; i + 1 < hex.length; i += 2) text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  const vin = text.replace(/[^A-HJ-NPR-Z0-9]/g, '');
  return vin.length >= 4 ? vin.slice(-4) : null;
}

async function elm() {
  if (!writeCh) { log('Connect first (step 1).'); return; }
  for (const [cmd, ms] of [['ATZ', 5000], ['ATE0'], ['ATL0'], ['ATS0'], ['ATH0'], ['ATAT1'], ['ATSP0']]) await ask(cmd, ms);
  const supported = new Set(bitmap(await ask('0100', 10000), 0x00));
  report.protocol = (await ask('ATDPN')).replace(/[\s>]/g, '');
  for (let base = 0x20; base <= 0xA0 && supported.has(base); base += 0x20) {
    const pid = '01' + base.toString(16).toUpperCase().padStart(2, '0');
    bitmap(await ask(pid, 4000), base).forEach((p) => supported.add(p));
  }
  report.supported = [...supported].sort((a, b) => a - b).map((p) => '0x' + p.toString(16).toUpperCase().padStart(2, '0'));
  log('Supported PIDs: ' + report.supported.join(' '));
  const tail = vinTail(await ask('0902', 5000, { hide: true }));
  report.checks.vinAnswered = tail !== null;
  log(tail ? `VIN answered (ends …${tail})` : 'VIN: no answer');
  // odometer answers stay off the report (it goes in a public repo); only yes/no and the km on screen
  const odo = await ask('01A6', 4000, { hide: true });
  report.checks.odometer01A6 = /41\s*A6/i.test(odo);
  const m = odo.toUpperCase().match(/41\s*A6\s*([0-9A-F]{2})\s*([0-9A-F]{2})\s*([0-9A-F]{2})\s*([0-9A-F]{2})/);
  if (m) log('Odometer (01A6): ' + Math.round(parseInt(m.slice(1, 5).join(''), 16) / 10) + ' km');
  await ask('ATSH7E0');
  report.checks.gearbox221E1C = /62\s*1E\s*1C/i.test(await ask('221E1C', 4000));
  await ask('ATSH7DF');
  await ask('ATRV');
  log(`Odometer: 01A6 ${report.checks.odometer01A6 ? 'yes' : 'no'}; gearbox 221E1C ${report.checks.gearbox221E1C ? 'yes' : 'no'}`);
  log('Car readings done.');
}

// ---- 3. Screen on ----

async function wake() {
  if (!('wakeLock' in navigator)) { report.checks.wakeLockApi = false; log('Wake lock: not in this browser. Try the video method.'); return; }
  try {
    const lock = await navigator.wakeLock.request('screen');
    report.checks.wakeLockApi = true;
    log('Wake lock: on');
    lock.addEventListener('release', () => log('Wake lock: released'));
  } catch (e) {
    report.checks.wakeLockApi = false;
    log('Wake lock refused: ' + e.message);
  }
}

async function video() {
  const v = $('awake');
  try {
    await v.play();
    report.checks.videoPlays = true;
    log('Video method: playing');
  } catch (e) {
    report.checks.videoPlays = false;
    log('Video method failed: ' + e.message);
  }
}

// ---- 4. Sound ----

let audio = null;
function beep() {
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.4, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.4);
  log('Beep played (audio state: ' + audio.state + ')');
}

function speak() {
  if (!('speechSynthesis' in window)) { log('No speech in this browser'); report.checks.speechApi = false; return; }
  report.checks.speechApi = true;
  const voices = speechSynthesis.getVoices();
  report.arabicVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ar')).map((v) => `${v.name} (${v.lang})`);
  log(`Voices: ${voices.length} in all, Arabic: ${report.arabicVoices.join(', ') || 'none listed'}`);
  const u = new SpeechSynthesisUtterance('تنبيه: حرارة المحرك مرتفعة');
  u.lang = 'ar-SA';
  const v = voices.find((x) => x.lang === 'ar-SA') || voices.find((x) => x.lang.toLowerCase().startsWith('ar'));
  if (v) u.voice = v;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

// ---- 5-6. Files ----

async function fileIn(e) {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    mark('fileIn', true);
    log(`Read ${f.name}: ${Object.keys(data).length} top-level keys`);
  } catch (err) {
    mark('fileIn', false);
    log('File read failed: ' + err.message);
  }
}

function testFile() {
  const body = JSON.stringify({ formatVersion: 2, test: true, at: new Date().toISOString() }, null, 2);
  return new File([body], 'rafeeq-test.json', { type: 'application/json' });
}

async function share() {
  const f = testFile();
  if (!navigator.share || (navigator.canShare && !navigator.canShare({ files: [f] }))) {
    report.checks.shareApi = false;
    log('Share with files: not in this browser. Try Download.');
    return;
  }
  report.checks.shareApi = true;
  await navigator.share({ files: [f] });
  log('Share sheet closed');
}

function download() {
  const url = URL.createObjectURL(testFile());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rafeeq-test.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  log('Download link clicked');
}

// ---- 7-8. Coming back ----

async function onVisibility() {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!hiddenAt) return;
  const away = Math.round((Date.now() - hiddenAt) / 1000);
  hiddenAt = 0;
  const connected = !!(device && device.gatt && device.gatt.connected);
  log(`Back after ${away} s: plug connected = ${connected}`);
  if (!connected || !writeCh) { report.checks[`aliveAfter${away}s`] = false; return; }
  const a = await send('ATRV', 3000);
  const alive = !a.timeout && /\d/.test(a.raw);
  report.checks[`aliveAfter${away}s`] = alive;
  log(`Plug answers after coming back: ${alive ? 'yes ' + visible(a.raw) : 'no'}`);
}

// ---- 9. Report ----

async function copyReport() {
  report.checks.serviceWorker = 'serviceWorker' in navigator;
  const text = '```json\n' + JSON.stringify(report, null, 2) + '\n```';
  const out = $('out');
  out.hidden = false;
  out.value = text;
  try {
    await navigator.clipboard.writeText(text);
    log('Report copied. Paste it in a message to me.');
  } catch {
    out.select();
    log('Copy blocked: select the text box and copy it by hand.');
  }
}

$('connect').addEventListener('click', safely(connect));
$('elm').addEventListener('click', safely(elm));
$('wake').addEventListener('click', safely(wake));
$('video').addEventListener('click', safely(video));
$('beep').addEventListener('click', safely(beep));
$('speak').addEventListener('click', safely(speak));
$('filein').addEventListener('change', safely(fileIn));
$('share').addEventListener('click', safely(share));
$('download').addEventListener('click', safely(download));
$('copy').addEventListener('click', safely(copyReport));
document.addEventListener('visibilitychange', safely(onVisibility));
document.addEventListener('click', (e) => {
  const box = e.target.closest('.check');
  if (!box) return;
  if (e.target.hasAttribute('data-yes')) mark(box.dataset.check, true);
  if (e.target.hasAttribute('data-no')) mark(box.dataset.check, false);
});
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // starts loading the voice list
log('Ready. ' + (navigator.bluetooth ? 'Bluetooth available.' : 'No Bluetooth here: open in Bluefy.'));
