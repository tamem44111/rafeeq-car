// Offline prayer times, Umm al-Qura method, ported line by line from the TV app's
// PrayerTimes.java: Fajr 18.5°, sunrise/sunset 0.833°, standard Asr, Isha 90 min after
// Maghrib (120 in Ramadan). Times are Riyadh time (UTC+3, no daylight saving).

const ZONE = 3.0;
const FAJR_ANGLE = 18.5, RISE_SET_ANGLE = 0.833, ASR_FACTOR = 1;
const ISHA_MINUTES = 90, ISHA_MINUTES_RAMADAN = 120;
const DAY_MS = 86400000;
export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const dsin = (d) => Math.sin(rad(d)), dcos = (d) => Math.cos(rad(d)), dtan = (d) => Math.tan(rad(d));
const fixAngle = (a) => { a -= 360 * Math.floor(a / 360); return a < 0 ? a + 360 : a; };
const fixHour = (h) => { h -= 24 * Math.floor(h / 24); return h < 0 ? h + 24 : h; };

function sun(jd) {
  const d = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * d);
  const q = fixAngle(280.459 + 0.98564736 * d);
  const l = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
  const e = 23.439 - 0.00000036 * d;
  const ra = deg(Math.atan2(dcos(e) * dsin(l), dcos(l))) / 15.0;
  return { decl: deg(Math.asin(dsin(e) * dsin(l))), eqt: q / 15.0 - fixHour(ra) };
}

const midDay = (jd, portion) => fixHour(12 - sun(jd + portion).eqt);

function sunAngleTime(jd, angle, portion, lat, beforeNoon) {
  const { decl } = sun(jd + portion);
  const noon = midDay(jd, portion);
  const t = deg(Math.acos((-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat)))) / 15.0;
  return noon + (beforeNoon ? -t : t);
}

function asrTime(jd, portion, lat) {
  const { decl } = sun(jd + portion);
  const angle = -deg(Math.atan(1 / (ASR_FACTOR + dtan(Math.abs(lat - decl)))));
  return sunAngleTime(jd, angle, portion, lat, false);
}

function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
}

const minutes = (hours) => Math.floor(fixHour(hours) * 60 + 0.5);
const hhmm = (m) => {
  m = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** {fajr, sunrise, dhuhr, asr, maghrib, isha} as "HH:MM" for a day "YYYY-MM-DD". */
export function computeDay(dateIso, city, hijriAdjust = 0) {
  const [y, mo, d] = dateIso.split('-').map(Number);
  const jd = julian(y, mo, d) - city.lon / (15 * 24.0);
  let t = [5, 6, 12, 13, 18];
  for (let pass = 0; pass < 2; pass++) {
    const p = t.map((h) => h / 24);
    t = [
      sunAngleTime(jd, FAJR_ANGLE, p[0], city.lat, true),
      sunAngleTime(jd, RISE_SET_ANGLE, p[1], city.lat, true),
      midDay(jd, p[2]),
      asrTime(jd, p[3], city.lat),
      sunAngleTime(jd, RISE_SET_ANGLE, p[4], city.lat, false),
    ];
  }
  const shift = ZONE - city.lon / 15.0;
  const [fajr, sunrise, dhuhr, asr, maghrib] = t.map((h) => minutes(h + shift));
  const gap = hijri(dateIso, hijriAdjust).month === 9 ? ISHA_MINUTES_RAMADAN : ISHA_MINUTES;
  return { fajr: hhmm(fajr), sunrise: hhmm(sunrise), dhuhr: hhmm(dhuhr), asr: hhmm(asr), maghrib: hhmm(maghrib), isha: hhmm(maghrib + gap) };
}

const HIJRI = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'Asia/Riyadh', year: 'numeric', month: 'numeric', day: 'numeric',
});

/** The Umm al-Qura date of a day; +1 means the Hijri date shown is one day later. */
export function hijri(dateIso, adjust = 0) {
  const [y, m, d] = dateIso.split('-').map(Number);
  const parts = HIJRI.formatToParts(new Date(Date.UTC(y, m - 1, d + adjust, 9)));
  const get = (type) => parseInt(parts.find((p) => p.type === type).value, 10);
  return { year: get('year'), month: get('month'), day: get('day') };
}

/** Today's date in Riyadh as "YYYY-MM-DD", plus or minus whole days. */
export function riyadhDate(nowMs, plusDays = 0) {
  return new Date(nowMs + ZONE * 3600000 + plusDays * DAY_MS).toISOString().slice(0, 10);
}

/** A Riyadh day "YYYY-MM-DD" and "HH:MM" as epoch ms. */
export function timeMs(dateIso, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return Date.parse(`${dateIso}T00:00:00+03:00`) + (h * 60 + m) * 60000;
}

/** The next of the five prayers after nowMs (never sunrise). */
export function nextPrayer(nowMs, todayTimes, tomorrowTimes) {
  const today = riyadhDate(nowMs);
  for (const name of PRAYERS) {
    const atMs = timeMs(today, todayTimes[name]);
    if (atMs > nowMs) return { name, atMs };
  }
  return { name: 'fajr', atMs: timeMs(riyadhDate(nowMs, 1), tomorrowTimes.fajr) };
}

/** The last of today's five prayers already called (never sunrise), or null before Fajr. */
export function prevPrayer(nowMs, todayTimes) {
  const today = riyadhDate(nowMs);
  let prev = null;
  for (const name of PRAYERS) {
    const atMs = timeMs(today, todayTimes[name]);
    if (atMs <= nowMs) prev = { name, atMs };
  }
  return prev;
}

/** True on a day of Ramadan (Umm al-Qura, with the owner's Hijri adjustment). */
export function ramadanAt(dateIso, adjust = 0) {
  return hijri(dateIso, adjust).month === 9;
}

/** The last hour before Maghrib: people rush home for Iftar. */
export function iftarHour(nowMs, maghribMs) {
  const left = maghribMs - nowMs;
  return left >= 0 && left <= 3600000;
}
