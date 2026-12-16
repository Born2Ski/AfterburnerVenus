# Development

The package's flows (`../flows/afterburner.json` and one file per language) are **built** from the
source in this folder. Never edit those JSON files by hand: change the source and run `dev/build.sh`.
Nothing in `dev/` is used on the GX.

## What is where

| Path | What |
|---|---|
| `flows/layout.json` | The cards and rows of the Switch pane: names, types, limits, labels, Dutch texts. Most changes start here |
| `flows/src/from_heater.js` | Function node "heater → screen": the heater's MQTT messages into the switches and indicators |
| `flows/src/ui_to_heater.js` | Function node "screen → heater": a touch on a switch into a command for the heater, with the start-up and safety rules |
| `flows/src/options.js` | Function node "options → screen and heater": the Options, Frost Mode, Schedule and Delayed Start/Stop cards |
| `flows/src/simulator.js` | A pretend Afterburner, for the tests, the mockup and a test build with a simulator tab |
| `flows/build_flows.py` | Turns the layout and the source into the flows and the mockup |
| `flows/test/` | Tests (see below); `fixtures/` holds a made-up user flow for the installer test |
| `design/mockup.template.html` → `design/switch-pane-mockup.html` | A clickable Switch pane in the browser, running the real flow code against the simulator |
| `build.sh` | Build, run all tests, write the package flows |
| `plugin/` | The Heater tab for the Venus OS v3.90 New UI (a gui-v2 plugin, test build): see `plugin/README.md` |
| `design/plugin-mockup.template.html` → `design/plugin-mockup.html` | The Heater tab in the browser, running the real flow code (`design/build_plugin_mockup.py`, after `build.sh`) |

The build also writes `flows/afterburner.json` (with a simulator tab, for a test GX without a heater)
and `flows/afterburner-pi5*.json` (the real-heater flows) inside `dev/`; they are not kept in git.

## Build and test (Mac)

```sh
dev/build.sh
```

It rebuilds everything, runs the tests below and stops at the first failure; only then it writes
`../flows/`. It needs `python3`, `node` and macOS's JavaScriptCore shell (`jsc`, built in).

| Test | Run from | What it checks |
|---|---|---|
| `jsc test/harness.js` | `dev/flows` | The three function nodes of the built flow against fake switches and the simulator: start-up, restart, safety, every card |
| `jsc test/pi5_build.js` | `dev/flows` | The real-heater flow is the tested one without the simulator |
| `node flows/test/install_flow_test.js` | `dev` | `../install-flow.js`: install, update, remove, other flows untouched, Node-RED API and flows.json |
| `node flows/test/i18n_test.js` | `dev` | Each language's flow: same nodes and logic, every text translated |
| `python3 -I test/mockup_smoke.py` | `dev/flows` | The mockup in a fake browser. Not part of `build.sh`: its first block still expects an older layout and fails; the second block (Options cards) passes |

To look at a change before it reaches a GX: open `design/switch-pane-mockup.html` in a browser.

## Beta and release

The GX follows the tag `latest`; betas go under the tag `beta` and are installed by hand (README,
"Beta versions").

- **Beta:** on a branch (e.g. `v1.6-beta`): raise `../version`, run `dev/build.sh`, commit, then
  `git tag -f beta && git push origin <branch> && git push -f origin beta`
- **Release:** merge into `main`, raise `../version` if needed, run `dev/build.sh`, commit, then
  `git tag -f latest && git push origin main && git push -f origin latest`.
  Every GX with PackageManager's GitHub auto-download on then updates by itself.

## A new GX or Raspberry Pi

Nothing from this folder is needed: follow *Requirements* and *Install* in the package README.
