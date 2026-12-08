# Rafeeq — test week in the Taurus

Seven days of normal driving, then one decision: keep the web app, fix it, or build a
native iPhone app (option B). Fill in the boxes as you go; a word or a number is enough.
No plate, VIN or km values in this file: the repo is public.

## Part 0. When the plug arrives (once, about 15 minutes)

You need a **BLE** plug: Vgate iCar Pro BLE 4.0, or OBDLink CX. A "Bluetooth 2.0/3.0"
plug will not show up on an iPhone.

1. Park, engine running, plug in the OBD port under the dashboard on the driver's side.
2. In **Bluefy**, open `https://tamem44111.github.io/rafeeq-car/spike.html`.
3. Do steps 1 to 8 on that page, then tap **Copy report** (step 9) and send it to me.
   It holds no VIN and no km value.
4. I paste it into `docs/spike-report.md` and we pick from it: how the screen stays on,
   sound or visual alerts, and whether "Send km to AutoCare" appears.

## Part 1. Set up (once, parked)

Open `https://tamem44111.github.io/rafeeq-car/` in Bluefy and bookmark it.

| # | Check | Expected | Result |
|---|---|---|---|
| S1 | Tap Connect, pick the plug | Status turns green "Connected"; speed and rpm show | |
| S2 | Settings → Language | Arabic and English both switch the whole screen | |
| S3 | AutoCare: Car → Settings → Back up now → Save to Files. Then in Rafeeq: Settings → Update from AutoCare → pick that file | Bluefy opens Files; the bottom line shows the next service | |
| S4 | Tap the service line | Sheet lists up to 3 services with km/days left and the file's date | |
| S5 | Settings → Destinations: add Home (press and hold the place in Google Maps, copy the numbers, paste) | A Home button appears at the bottom | |
| S6 | Tap Home; come back to Bluefy | Maps opens with the route; Rafeeq reconnects by itself | |
| S7 | Press and hold Home | Choice of Google Maps or Waze; the choice is kept | |
| S8 | Only if the service sheet shows **Send km to AutoCare**: tap it, save the file, then in AutoCare: Restore a backup → pick the file → **Add to what is here** | AutoCare shows the new reading (for this file it offers no other button) | |
| S9 | Engine off, plug still in, Rafeeq open | Within about 10 s the status says "Turn the ignition on"; start the engine and it carries on by itself | |
| S10 | While it says "Turn the ignition on", tap **Stop** | The Connect button comes back | |

## Part 2. Every drive, 7 days

Glance at these at a red light or after parking, never while moving.

| Day | Speed vs dash (within 5 %?) | Engine temp after 10 min (90-105 °C?) | Battery while running (13.8-14.6 V?) | Reconnected by itself after engine off/on? | Fault codes? Did the explanation make sense? | Phone battery used per hour (%) | Notes |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| 4 | | | | | | | |
| 5 | | | | | | | |
| 6 | | | | | | | |
| 7 | | | | | | | |

**Car battery:** if the car will sit for more than 2 days, unplug the plug.
Note any morning the car was slow to start: ______

## Part 3. Alert test (once, parked, a quiet empty spot)

1. Parked: Settings → Speed alert above → **1** → Save.
2. Turn the ring/silent switch to **silent** (orange showing), volume up.
3. Roll forward a few metres.
4. Expected: a beep, then the recorded voice says "خفّف السرعة", and the banner shows.
   Heard with the silent switch on? ______
5. Only if not heard: switch silent off, close and reopen Rafeeq, Connect, roll again.
   Heard now? ______
6. Stop. Settings → Speed alert above → **120** → Save. Check it reads 120: ______

## Part 4. Known limits (no need to report these)

- While Google Maps or Waze is in front, Rafeeq pauses and its alerts stop. Coming back
  reconnects it.
- A 2013 Taurus probably does not report its odometer, so "Send km to AutoCare" will
  likely never appear. That is expected.
- Rafeeq shows the services from the last AutoCare file you loaded; km left are as of
  that file, days left count down by themselves. Picking an older file changes nothing.
- If the plug drops while driving, settings stay locked for 2 minutes in case the car is
  still moving.

## Part 5. After the week

### Fix list

| # | What went wrong | When / how often | How bad (1 annoying, 2 bad, 3 unsafe) |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |

### Go native (option B)?

A native iPhone app keeps the plug connected with the phone locked or Maps in front,
and can alert in the background. It costs a paid Apple developer account and a longer
build. Answer these; two or more "yes" means it is worth it.

| Question | Yes / No |
|---|---|
| Did the connection drop when the phone locked or Maps was open, and that mattered? | |
| Did the screen turn off by itself while driving? | |
| Did you miss an alert because Rafeeq was not in front? | |
| Did you have to tap Connect again more than once a day? | |
| Did Bluefy itself get in the way (crashes, slow, pop-ups)? | |

Decision: keep web / fix web / go native: ______
