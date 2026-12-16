#!/bin/sh
# Builds the package's flows from the source in dev/ and runs all tests:
#   1. rebuilds the flows from dev/flows/layout.json and dev/flows/src/*.js, and the mockup
#      dev/design/switch-pane-mockup.html; runs all tests (stops if any fails),
#   2. writes the Pi flow into the package: flows/afterburner.json, plus one file per language
#      (flows/afterburner.<lang>.json), and the Heater tab: plugin/Afterburner.json (built by plugin/build_plugin.py).
#
#   dev/build.sh          (macOS: the tests use JavaScriptCore's jsc, node and python3)
#
# Beta (installed by hand, see README "Beta versions"): on a branch, raise ../version, run this, commit, then
#   git tag -f beta && git push origin <branch> && git push -f origin beta
# Release (PackageManager updates every GX that has GitHubAutoDownload on): on main, raise ../version,
# run this, commit, then
#   git tag -f latest && git push origin main && git push -f origin latest
set -e
cd "$(dirname "$0")"
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc

(cd flows && python3 -I build_flows.py > /dev/null)
(cd flows && $JSC test/harness.js | tail -n 1 | grep -q 'ALL PASSED') || { echo "harness failed"; exit 1; }
(cd flows && $JSC test/pi5_build.js | tail -n 1 | grep -q 'ALL PASSED') || { echo "pi5 build test failed"; exit 1; }
node flows/test/install_flow_test.js | tail -n 1 | grep -q 'ALL PASSED' || { echo "install-flow test failed"; exit 1; }
node flows/test/i18n_test.js | tail -n 1 | grep -q 'ALL PASSED' || { echo "translation test failed"; exit 1; }
bash -n ../setup
sh plugin/test/install_tab_test.sh | tail -n 1 | grep -q 'ALL PASSED' || { echo "install-tab test failed"; exit 1; }
# The Heater tab is built separately (plugin/build_plugin.py needs the gui-v2 source and Qt tools): it must be
# built for this version.
python3 -I -c "import json,sys; sys.exit(json.load(open('plugin/Afterburner.json'))['version'] != open('../version').readline().strip().lstrip('v'))" \
    || { echo "plugin/Afterburner.json is not built for $(cat ../version): run plugin/build_plugin.py"; exit 1; }

cp flows/afterburner-pi5.json ../flows/afterburner.json
for f in flows/afterburner-pi5.??.json; do                 # translations: flows/afterburner.<lang>.json
    [ -e "$f" ] && cp "$f" "../flows/afterburner.${f#flows/afterburner-pi5.}"
done
mkdir -p ../plugin && cp plugin/Afterburner.json ../plugin/Afterburner.json
echo "tests passed; flows for package $(cat ../version) written to flows/"
