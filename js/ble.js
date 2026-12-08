// Web Bluetooth link to the OBD plug (Bluefy on the iPhone). Not unit-tested: it needs the
// real plug. js/elm.js does all the talking through the Link this returns.

// Known BLE OBD services: generic FFF0 and FFE0 (Vgate and clones), 18F0 (vLinker),
// and OBDLink CX's own service. Put the one the plug check found first.
export const SERVICE_CANDIDATES = [0xFFF0, 0xFFE0, 0x18F0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];

const has = (ch, prop) => !!(ch.properties && ch.properties[prop]);

/** Asks the user to pick the plug (needs a tap), then opens the link. */
export async function connect() {
  if (!navigator.bluetooth) throw new Error('NO_BLUETOOTH');
  const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICE_CANDIDATES });
  return open(device);
}

/** Opens the link again to a plug picked before (after the engine was off, or out of range). */
export async function reconnect(device) {
  return open(device);
}

async function open(device) {
  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  let writeCh = null, notifyCh = null;
  for (const s of services) {
    const chars = await s.getCharacteristics().catch(() => []);
    const w = chars.find((c) => has(c, 'write') || has(c, 'writeWithoutResponse'));
    const n = chars.find((c) => has(c, 'notify') || has(c, 'indicate'));
    if (w && n) { writeCh = w; notifyCh = n; break; }
  }
  if (!writeCh) throw new Error('NO_OBD_SERVICE');

  const dataListeners = [], dropListeners = [];
  const decoder = new TextDecoder();
  const onValue = (e) => {
    const text = decoder.decode(e.target.value, { stream: true });
    dataListeners.forEach((cb) => cb(text));
  };
  const onDrop = () => dropListeners.forEach((cb) => cb());
  notifyCh.addEventListener('characteristicvaluechanged', onValue);
  device.addEventListener('gattserverdisconnected', onDrop);
  await notifyCh.startNotifications();

  const encoder = new TextEncoder();
  return {
    device,
    async write(text) {
      const bytes = encoder.encode(text + '\r');
      for (let i = 0; i < bytes.length; i += 20) {
        const part = bytes.slice(i, i + 20);
        if (has(writeCh, 'writeWithoutResponse') && writeCh.writeValueWithoutResponse) await writeCh.writeValueWithoutResponse(part);
        else if (writeCh.writeValueWithResponse) await writeCh.writeValueWithResponse(part);
        else await writeCh.writeValue(part);
      }
    },
    get connected() { return !!device.gatt.connected; },
    onData(cb) { dataListeners.push(cb); },
    onDisconnect(cb) { dropListeners.push(cb); },
    close() {
      notifyCh.removeEventListener('characteristicvaluechanged', onValue);
      device.removeEventListener('gattserverdisconnected', onDrop);
      if (device.gatt.connected) device.gatt.disconnect();
    },
  };
}
