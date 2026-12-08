# Rafeeq — car screen for the iPhone

A web page that reads a car through a Bluetooth (BLE) OBD plug: speed, rpm, engine
temperature, battery, fuel, fault codes with plain explanations, sound alerts, the next
prayer, saved destinations, and the next service from AutoCare.

- Open it in **Bluefy** (free in the App Store): Safari has no Web Bluetooth.
- The plug must be **BLE** (for example Vgate iCar Pro BLE 4.0 or OBDLink CX).
- It only **reads** the car. The one exception is "Clear codes", which works only when the
  car is stopped and after you confirm.
- **Your data stays on your phone** (in Bluefy's storage). This page has no account, no
  analytics, and sends nothing anywhere.
- `spike.html` is a one-off check page for the first test with a new plug.
- `index.html?demo` runs with a pretend car, to try the screens without a plug.
- **No signal:** where the browser supports it (Safari does; Bluefy may not), the app keeps
  an offline copy and opens with no internet. The car readings never need internet.

Tests: `node --test` (Node 24, no dependencies).
After changing any app file, run `node tools/sw-version.mjs` so phones get the new copy
(a test fails until you do).
