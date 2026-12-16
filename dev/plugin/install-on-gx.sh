#!/bin/sh
# Puts the Heater tab (Afterburner.json) on a GX, or takes it off, for testing. Needs SSH access as root.
#   dev/plugin/install-on-gx.sh root@<GX address>          install or update
#   dev/plugin/install-on-gx.sh root@<GX address> remove   take it off
# Works with gui-v2 v1.4.6 (Venus OS v3.90-beta19): the GUI loads the plugins linked in /data/apps/enabled and
# notices changes there itself. From gui-v2 v1.4.7 on, apps are added with venus-extension-manager instead.
# /data survives firmware updates, so the tab stays until it is removed.
set -e
gx=$1
[ -n "$gx" ] || { echo "usage: $0 root@<GX address> [remove]"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
app=/data/apps/available/Afterburner
if [ "$2" = remove ]; then
    ssh "$gx" "rm -f /data/apps/enabled/Afterburner && rm -rf $app && echo 'Heater tab removed'"
    exit 0
fi
[ -f "$here/Afterburner.json" ] || { echo "build it first: dev/plugin/build_plugin.py"; exit 1; }
ssh "$gx" "mkdir -p $app/gui-v2 /data/apps/enabled"
scp -q "$here/Afterburner.json" "$gx:$app/gui-v2/.Afterburner.json.new"
# Renamed into place: the GUI watches the directory, and must see a whole file.
ssh "$gx" "mv $app/gui-v2/.Afterburner.json.new $app/gui-v2/Afterburner.json && ln -sfn $app /data/apps/enabled/Afterburner && echo 'Heater tab installed; reload Remote Console'"
