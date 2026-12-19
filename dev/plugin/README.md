# Heater tab (Venus OS v3.90 New UI)

A page of its own in the navigation bar, **Heater**, and a card in the Switches pane, with everything v1.6.1 has
on the Switch pane: start and stop, setpoint (or power), what the heater is doing, its readings, delayed start and
stop, the 14 timers, Sync Heater Clock, and frost protection. Design: `../design/plugin-mockup.html`.

**Test build.** The package installs it on Venus OS v3.90 and newer (`../../install-tab.sh`, called by `setup`), but it
works only with **gui-v2 v1.4.6 = Venus OS v3.90-beta19**. gui-v2 v1.4.7 and later need a different plugin name
(`AppId.PluginName`) and install it with venus-extension-manager; there the GUI ignores this build.

## How it works

The tab is a gui-v2 plugin. It does not talk to the heater: the Afterburner flow in Node-RED stays in charge, with
its safety rules. The tab reads and writes the flow's virtual switches on D-Bus (MQTT in Remote Console), as the
Switch pane does. It finds each switch by its serial number, which is the Node-RED node ID that the flow fixes per row
(`ROW_IDS` in `../flows/build_flows.py`). The flow writes the exact values of the Options cards (timers, next start,
heater clock, delay) as JSON into the Name of the Options switch (`info()` in `../flows/src/options.js`).
So the tab needs **this flow**: with an older one it says "Afterburner flow too old".

| File | What |
|---|---|
| `Afterburner/HeaterPage.qml` | The tab: chooses the view and scales it from 800 × 352 to the space it gets |
| `Afterburner/HomeView.qml`, `Dial.qml` | Dial with the cabin temperature, Start/Stop, state with its steps, readings, three tiles |
| `Afterburner/Words.qml`, `Afterburner_*.ts` | Every text of the tab, in English, and the translations (Dutch so far). A new language is one more `.ts` file |
| `Afterburner/Arc.qml`, `Icon.qml`, `icon_*.svg` | Rings made of plain boxes, and icons as images. No `QtQuick.Shapes`: on the touchscreen of a Pi 3B+ (VideoCore IV) everything drawn with its curve renderer stayed empty in v1.7~1 |
| `Afterburner/DelayView.qml`, `ScheduleView.qml`, `TimerView.qml`, `FrostView.qml` | The pages behind the tiles |
| `Afterburner/HeaterCard.qml` | The Switches pane card |
| `Afterburner/SettingsPage.qml` | Settings → Integrations → UI plugins → Afterburner: the version the GUI is running (`build_plugin.py` fills it in from `../../version`) |
| `Afterburner/HeaterData.qml`, `HeaterRow.qml` | Finds the flow's switches; reads and writes them |
| `build_plugin.py` | Builds `Afterburner.json` with Victron's plugin compiler |
| `install-on-gx.sh` | Puts the tab on a GX over SSH, or takes it off, without installing the package |
| `test/` | Test rig: the compiled plugin on a stand-in New UI, against the built flow and the pretend heater |

## Build and test (Mac)

From `dev/`, with a gui-v2 source checkout at v1.4.6 and a Python that has PySide6 (`pip install PySide6`):

```sh
python3 plugin/build_plugin.py <gui-v2 source> <that Python's site-packages/PySide6>
QT_QPA_PLATFORM=offscreen <that Python> plugin/test/test_plugin.py [screenshot folder]
sh plugin/test/install_tab_test.sh       # what setup does on the GX, in a test folder (also run by build.sh)
```

Then `build.sh` copies `Afterburner.json` into the package (`../plugin/`); it refuses a build for another version.

The build is reproducible: the same source gives the same `Afterburner.json`. The file times inside it follow the
contents: Qt keeps compiled pages on disk by that time, and would show the old pages after an update if it stayed the same. The test needs
`flows/afterburner.json` (`flows/build_flows.py`) and takes about 2 minutes: 66 checks, every page tapped through,
and what reaches the heater compared with what the heater's web page sends.

## Test on the Pi 2

1. Update the Pi 2 to **v3.90-beta19, Large image**: in Remote Console, Settings → General → Firmware → Online
   updates, choose the beta (release candidate) feed and the Large image, then check for updates. Or write
   `venus-image-large-raspberrypi2-20261215113947-v3.90-beta19.wic.gz` (Victron's `candidate` feed) to the SD card as
   in `SETUP-PI2-MAC.md`; that erases the card.
2. Node-RED: import `dev/flows/afterburner.json` (the build with the SIMULATOR tab), replacing the nodes that are
   already there, and Deploy.
3. Install the package from the branch `heater-tab` (README, *Install*, with `heater-tab` for `latest`), then
   import the simulator flow again: the package's own flow is for a real heater and ignores the pretend one.
   Or, without the package, from the Mac: `dev/plugin/install-on-gx.sh root@PI`. Reload Remote Console.
4. Check:

| # | Do | Expected |
|---|---|---|
| P1 | Look at the navigation bar | **Heater** (flame) between Overview and Notifications; the tab shows the stopped heater |
| P2 | Compare with the Switch pane | Same setpoint, state, timers and frost settings |
| P3 | Start, wait, Stop | Steps Glow → Ignite → Flame → Running; readings appear; Stop walks the cool-down steps |
| P4 | Drag the dial; tap + + − quickly | The setpoint follows; after + + − the heater ends on the last value |
| P5 | Delayed start 15 min, then Cancel | Countdown ring; tile shows the time; Cancel clears it |
| P6 | Schedule: edit timer 1, Save; Add timer, Save | List updates; the SIMULATOR tab's debug shows the timer message |
| P7 | Frost: On, drag start and target, Max power, Soak, hours | Each change goes to the heater about a second after the last touch |
| P8 | Switches pane | The Afterburner card: state, setpoint ± and Start/Stop |
| P9 | Switch pane and Device List | The Options row still shows its normal name (its Name field now holds data for the tab) |
| P10 | SIMULATOR tab: Power loss, then Power on | "Heater offline", then the tab comes back |

The tab does not check where it is shown: in Remote Console it can control the heater too. A view-only remote is
planned.
