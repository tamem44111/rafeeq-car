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

## Part 1b. New features (once each)

| # | Check | Expected | Result |
|---|---|---|---|
| N1 | Open Rafeeq and Connect **before** starting the engine (ignition off), then start the car | The bottom line says "Battery at start: … V · good / watch it / weak". Write the volts: | |
| N2 | Do N1 on 3 different mornings; tap the battery line | The sheet lists each start with the lowest volts and the volts before the start | |
| N3 | Connect with the car parked | The riding dua shows over the gauges; it goes when you drive off, or when tapped | |
| N4 | Settings → turn **Remember where I park** on → Save | iPhone asks for location for Bluefy (allow it). If it says location is not allowed, note it: | |
| N5 | After a drive with N4 on: stop the engine, walk away, open Rafeeq | A **Where I parked** button; it opens walking directions in Google Maps to the car | |
| N6 | Turn **Remember where I park** off → Save | The Where I parked button goes (the place is deleted) | |
| N7 | Let the fuel drop under the low-fuel setting (or set it to 60 % for the test, then back) | A **Nearest petrol** button; it opens a petrol search near you | |
| N8 | 10 minutes before a prayer | A **Nearest mosque** button; it opens a mosque search; it goes 20 min after the prayer | |
| N9 | Tap the fault-codes line with no codes | The sheet opens with "No fault codes" and "Self-tests: N of M done" | |
| N10 | In the codes sheet, stopped: **Send to mechanic** | The iPhone share sheet (or WhatsApp) opens with the codes as text, no VIN or km | |
| N11 | After clearing codes (only if you ever do): look at the self-tests line each day | The count goes up as the car re-checks itself; write how many days it took: | |
| N12 | With an AutoCare file loaded, drive 20+ km, open the service sheet | It says about how many km you drove since the file, and the km left show "≈" | |
| N13 | Ramadan (from 8 Feb 2027): the top bar | Maghrib shows as "الإفطار", Fajr as "نهاية السحور" | |
| N14 | Ramadan, the last hour before Maghrib, speed alert test (Part 3 with limit 1) | The voice says "الفطور قريب، لا تستعجل. خفّف السرعة." | |
| N15 | A hot day: watch the first 10 minutes after a cold start | No "engine heat rising" warning while it warms up. If it speaks, write the engine temperature shown: | |
| N16 | Stop for petrol (engine off 1–2 min), then drive on | No heat warning at the restart | |
| N17 | Engine running, parked: turn on the AC fan full and the headlights | No new "did not start" line under the battery | |
| N18 | Ramadan, first night (7 Feb 2027) and Eid eve: compare Isha in Rafeeq with the mosque | Same time, or note the difference: | |

### Round 2 checks (added 12 Dec 2026)

| # | Check | Expected | Result |
|---|---|---|---|
| R1 | Connect parked, engine running 5+ min: look for a **Gearbox** tile | It shows a temperature (about 40–90° after a short drive). If there is no Gearbox tile at all, write "no tile" (the car did not answer the Ford request; nothing else changes): | |
| R2 | After 15+ minutes of steady driving, stopped: open the fault-codes sheet | A line "Fuel balance: …" — "still learning" for the first days, then "good". If it says lean/rich/uneven, write it: | |
| R3 | A morning with the car parked overnight, Connect before starting (tap the dua away, or turn it off) | The **Coolant check** card asks whether the coolant tank is at the MIN line or above, over the gauges. Answer it (look under the bonnet, engine cold, never open the cap hot). It must not show while driving, at a red light, or with a warm engine | |
| R4 | Answer R3 with **Below it**; Rafeeq asks again 2 days later (cold engine); answer **Below it** again | After the second "Below it" a line says the coolant keeps dropping (have the water pump checked) | |
| R5 | Stopped: tap **Help** | Emergency numbers 911 / 993 / 996 and Najm 920000560 with call buttons. **Check Najm's number on najm.sa or the Najm app:** | |
| R6 | Settings → **Road speed limits** on → Save, then drive the Dhahran–Dammam highway (or Abu Hadriyah road) | A round sign by the speed shows the posted limit (120 or 140). Write any road where the sign was wrong: | |
| R7 | With R6 on, just drive normally (**never speed to test this**; the alert itself is covered by the app's tests) | The speeding alert never speaks while you are under the sign's limit. If it does, write the road and the sign shown: | |
| R8 | A dusty or rainy day with an official warning for Dammam (ncm.gov.sa) | Stopped: a warning line at the bottom; tapping it lists the warning in Arabic. Moving: the line is gone | |
| R9 | Before R8 works: the weather-warnings feed must be on GitHub (needs your OK to push the workflow) | github.com/tamem44111/rafeeq-car → Actions shows "NCM feed" running every 30 min and a branch named **feed** | |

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
- The battery check only works when Rafeeq is open and connected **before** the engine
  starts. Opened after, there is nothing to measure.
  A start in the few seconds while the plug is still setting up can also be missed.
- The Self-tests line reads the engine computer that answers first. That is right for the
  Taurus; other cars with a separate gearbox computer may show a wrong count.
- The km driven since the AutoCare file are worked out from speed, so they are an
  estimate (shown with "≈"). They are never sent to AutoCare.
- "Where I parked" needs the iPhone's location and works only when it is turned on.
- The Nearest buttons search around the phone; the first result is not always the closest
  one in Waze.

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
