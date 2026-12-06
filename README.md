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
| **01. Heating** | Diesel Heater (on/off) · Heat Target (setpoint slider, with the cabin temperature shown in the same row) · Heater Activity (run state, or the error while there is one, or *Offline*) · Frost Mode (on/off) |
| **02. Heater status** | Heater Body (°C) · Fan (RPM) · Glow Plug power (W, current × voltage) while starting and stopping, **replaced by the cabin temperature while the heater runs** · Altitude. The whole card is **hidden while the heater is stopped or disconnected** |
| 03. Heater details | Supply voltage, fuel use and pump, glow plug A and V, GPIO, analogue input, board temperature, humidity, pressure. **Not shown on the Switch pane**; the values are under Device List |

**Language:** the cards follow the GX language (*Settings → General → Language*) when the package
has it: **English** and **Dutch** (Nederlands) so far; error codes stay in English. The language is
chosen at install and at every update; after changing the GX language, run
`/data/AfterburnerVenus/setup install` once (or wait for the next update).

If the heater is set to fixed-power mode on its own screen or app, a Heat Power slider (0–100 %)
takes the place of Heat Target. Rows for sensors that are not fitted stay hidden.

## Safety: it controls a fuel-burning appliance

- **A restart never starts the heater.** After a reboot, a power cut or a Node-RED restart the
  flow ignores the switches until the heater has reported its own state, and then shows that.
- Commands go out **only when you touch a control**, never retained, and only while the heater
  is online. When it goes offline the controls disappear and nothing is sent or queued.
- The Afterburner's own screen, app and remote keep working at all times; the heater is the
  source of truth and the Switch pane follows it.
- **Frost Mode** is the heater's own feature: when it is on, the *heater* starts itself below its
  frost temperature (set on the Afterburner). That is not the flow.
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
the flow sends it nothing but a status request (`Refresh`). After a **Venus OS update**
PackageManager runs the install again at the next boot; nothing to do.

## Remove

```sh
/data/AfterburnerVenus/setup uninstall
```

This takes the Afterburner tab out of Node-RED (your other flows stay) and the cards disappear
from the Switch pane. The heater is not affected.

## Files

| File | What |
|---|---|
| `setup` | SetupHelper script: install, update, uninstall |
| `install-flow.js` | Puts the Afterburner tab into Node-RED, or takes it out, leaving other flows alone |
| `flows/afterburner.json`, `flows/afterburner.nl.json` | The Node-RED flow, in English and Dutch (same nodes) |
| `version`, `gitHubInfo`, `firstCompatibleVersion`, `AUTO_INSTALL` | PackageManager's package files |
