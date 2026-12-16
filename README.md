# AfterburnerVenus

Controls and readings for an **Afterburner** diesel heater controller on the **Venus OS Switch
pane** (the new UI, gui-v2), as a Node-RED flow. Installed and kept up to date by
[SetupHelper](https://github.com/kwindrem/SetupHelper)'s PackageManager.

The flow talks to the Afterburner over MQTT, through the broker built into Venus OS. Nothing in
Venus OS itself is changed: the package adds one Node-RED tab, **Afterburner**, next to your own
flows and never touches those.

## What you get

| Card | Rows |
|---|---|
| **01. Heating** | Diesel Heater (on/off) · Heat Target (setpoint slider) · Heater Activity (run state, or the error while there is one, or *Offline*) · **Options** (on/off: opens card 04) |
| **02. Heater status** | Heater Body (°C) · Fan (RPM) · Glow Plug power (W, current × voltage) while starting and stopping, **replaced by the cabin temperature while the heater runs** · Altitude. The whole card is **hidden while the heater is stopped or disconnected** |
| 03. Heater details | Supply voltage, fuel use and pump, glow plug A and V, GPIO, analogue input, board temperature, humidity, pressure. **Not shown on the Switch pane**; the values are under Device List |
| 04. Options *(while Options is on)* | Frost Mode Details · Schedule Details · Delayed Start/Stop Details: on/off switches that each open their card below, one at a time · **Sync Heater Clock** (a setting: while on, the heater's clock is set from the GX clock on connect and daily) |
| 05. Frost Mode | Frost Mode (on/off) · Start Below · When Started (stop at target, hold frost target, hold usual setpoint) · Target · Max Power · Soak Time · Allowed From / Until |
| 06. Schedule | The heater's 14 timers: Timer · Action · Start · Stop · Days · Temperature · **Save** · Status (Saved, Not saved, Off, Overlaps timer n). Changes are sent only with Save |
| 07. Delayed Start/Stop | Start in (heater stopped) or Stop in (running): 15 min to 8 h · Time Left |

Cards 04–07 close by themselves 5 minutes after the last touch, and while the heater is offline.

**Language:** the cards follow the GX language (*Settings → General → Language*) when the package
has it: **English** and **Dutch** (Nederlands) so far; error codes stay in English. The language is
chosen at install and at every update; after changing the GX language, run
`/data/AfterburnerVenus/setup install` once (or wait for the next update). The Heater tab (below)
follows the GX language at once, except the heater's state, which comes from the flow.

If the heater is set to fixed-power mode on its own screen or app, a Heat Power slider (0–100 %)
takes the place of Heat Target. Rows for sensors that are not fitted stay hidden.

**Heater tab (test build, Venus OS v3.90 beta 19).** On Venus OS v3.90 the package also adds a
**Heater** page to the navigation bar of the new UI, and an Afterburner card to the Switches pane:
a dial for the setpoint with the cabin temperature under it, a Start/Stop button with the start-up
steps, the readings, and pages for the delayed start and stop, the timers and frost protection, with
buttons instead of on/off switches. It works through the same flow, so the cards above keep working next to it. On older
Venus OS only the cards are installed. The tab is built for gui-v2 v1.4.6 (beta 19); the next betas
change how such tabs are named and installed, so a later beta may not show it until it is rebuilt.

## Safety: it controls a fuel-burning appliance

- **A restart never starts the heater.** After a reboot, a power cut or a Node-RED restart the
  flow ignores the switches until the heater has reported its own state, and then shows that.
- Commands go out **only when you touch a control**, never retained, and only while the heater
  is online. When it goes offline the controls disappear and nothing is sent or queued.
- The Afterburner's own screen, app and remote keep working at all times; the heater is the
  source of truth and the Switch pane follows it.
- **Frost Mode**, the **timers** (Schedule) and a **delayed start** are the heater's own features:
  once set, the *heater* starts itself (below its frost temperature, at a timer's start time, when
  the countdown ends), also when the touchscreen is off. The flow only sets them when you touch a
  control; on its own it sends nothing but status requests, timer reads and, if Sync Heater Clock
  is on, the time.
- To take the touchscreen out of the loop at once: *Settings → Integrations → Node-RED → off*.
- Test it yourself before relying on it, with the heater in view. Use at your own risk.

## Requirements

1. Venus OS **v3.85 or newer, Large image**, with Node-RED switched on
   (*Settings → Integrations → Node-RED*).
2. SetupHelper installed (see its ReadMe, "blind install").
3. *Settings → Integrations → MQTT Access → on*, and a Network Security Profile the Afterburner
   can use: it has no TLS, so **Unsecured** (no login) or **Weak** (login untested).
4. On the Afterburner (its web page or menus), MQTT: host = the GX device's IP address
   (on a Raspberry Pi running its own hotspot, the hotspot address), port 1883, **enabled**,
   "retain status topics" on, login empty for Unsecured. Wi-Fi STA sleep mode off.
5. **One Afterburner per GX device.** The flow follows the first `<prefix>/status` topic it sees
   on the broker.

## Install

PackageManager has no menus in the new UI, but it works in the background. Either way below
takes about a minute; the cards then appear on the Switch pane.

**From GitHub**, over SSH on the GX device:

```sh
wget -qO - https://github.com/Born2Ski/AfterburnerVenus/archive/latest.tar.gz | tar -xzf - -C /data
rm -rf /data/AfterburnerVenus && mv /data/AfterburnerVenus-latest /data/AfterburnerVenus
/data/AfterburnerVenus/setup install
```

**With a USB stick** (no internet needed): download
[`AfterburnerVenus-latest.tar.gz`](https://github.com/Born2Ski/AfterburnerVenus/archive/latest.tar.gz)
(on a Mac, stop Safari from unpacking it), copy it unopened to the top folder of a USB stick and
put the stick in the GX device. PackageManager copies it to `/data/AfterburnerVenus` and installs
it. Watch with `tail -F /var/log/PackageManager/current | tai64nlocal`, then remove the stick.

How the tab goes in: when Node-RED runs without a GX password, through Node-RED's own admin
API, like *Import + Deploy (modified nodes)* in the editor: your other flows keep running.
With a GX password set, Node-RED is stopped for a few seconds, `flows.json` is edited (a copy of
the previous one is kept as `flows.json.before-afterburner`) and Node-RED is started again.

## Automatic updates

The package carries the `AUTO_INSTALL` flag, so PackageManager installs each new version by
itself once it has downloaded it. Tell PackageManager once to look on GitHub every day:

```sh
dbus -y com.victronenergy.settings /Settings/PackageManager/GitHubAutoDownload SetValue 3
```

(0 = off, 1 = every 10 minutes, 2 = hourly, 3 = daily; this applies to all your packages.)
To keep downloading but install new versions of this package only by hand:
`touch /data/setupOptions/AfterburnerVenus/DO_NOT_AUTO_INSTALL`.

An update replaces only the Afterburner nodes that changed. The heater keeps running as it is;
the flow sends it nothing but a status request (`Refresh`) and reads its timers. After a **Venus OS update**
PackageManager runs the install again at the next boot; nothing to do.

**Beta versions** are published under the tag `beta`, for testing. Install one by hand with the
commands under *Install*, replacing `latest` by `beta` (three times). The Heater tab test build is
on the branch `heater-tab`: replace `latest` by `heater-tab` the same way. PackageManager keeps
following `latest` and does not go back to an older version by itself; to return to the release,
run the same commands with `latest` again.

## Remove

```sh
/data/AfterburnerVenus/setup uninstall
```

This takes the Afterburner tab out of Node-RED (your other flows stay), the cards disappear
from the Switch pane and the Heater tab from the navigation bar. The heater is not affected.

## Files

| File | What |
|---|---|
| `setup` | SetupHelper script: install, update, uninstall |
| `install-flow.js` | Puts the Afterburner tab into Node-RED, or takes it out, leaving other flows alone |
| `install-tab.sh`, `plugin/Afterburner.json` | The Heater tab for the new UI on Venus OS v3.90 (built from `dev/plugin`), and what adds or removes it |
| `flows/afterburner.json`, `flows/afterburner.nl.json` | The Node-RED flow, in English and Dutch (same nodes) |
| `version`, `gitHubInfo`, `firstCompatibleVersion`, `AUTO_INSTALL` | PackageManager's package files |
| `dev/` | The source the flows are built from, the tests and a clickable mockup (see `dev/README.md`). Not used on the GX |
