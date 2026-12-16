#!/bin/sh
# Adds the Heater tab to the Venus OS New UI (gui-v2), or takes it away. Called by setup.
#   install-tab.sh install|remove [root]     (root: a test folder that stands for /)
# The tab is a gui-v2 plugin (plugin/Afterburner.json, built from dev/plugin). gui-v2 loads the plugins linked in
# /data/apps/enabled and notices changes there by itself; Remote Console gets them over MQTT. It needs Venus OS
# v3.90 (beta 19: gui-v2 v1.4.6). On older Venus OS nothing is installed and an earlier copy is taken away.
# Only its own files are touched: /data/apps/available/Afterburner and the link to it.
action=$1
root=$2
pkg=$(cd "$(dirname "$0")" && pwd)
app=$root/data/apps/available/Afterburner
link=$root/data/apps/enabled/Afterburner

remove() {
    if [ -L "$link" ] && [ "$(readlink "$link")" = "/data/apps/available/Afterburner" ]; then rm -f "$link"; fi
    if [ -d "$app" ]; then rm -rf "$app" && echo "Heater tab removed"; fi
    return 0
}

if [ "$action" = remove ]; then
    remove
    exit 0
fi
[ "$action" = install ] || { echo "usage: install-tab.sh install|remove"; exit 1; }

if [ ! -d "$root/opt/victronenergy/gui-v2" ] && [ ! -d "$root/var/www/venus/gui-v2" ]; then
    echo "Heater tab not installed: no New UI"
    remove
    exit 0
fi
version=$(head -n 1 "$root/opt/victronenergy/version" 2>/dev/null)
number=$(echo "$version" | sed -n 's/^v\{0,1\}\([0-9][0-9]*\)\.\([0-9][0-9]*\).*/\1 \2/p')
set -- $number
if [ -z "$number" ] || [ $(( $1 * 1000 + $2 )) -lt 3090 ]; then
    echo "Heater tab not installed: it needs Venus OS v3.90 or newer (this is ${version:-unknown})"
    remove
    exit 0
fi
if { [ -e "$link" ] || [ -L "$link" ]; } && [ "$(readlink "$link")" != "/data/apps/available/Afterburner" ]; then
    echo "Heater tab not installed: $link is not ours"
    exit 1
fi
mkdir -p "$app/gui-v2" "$root/data/apps/enabled" || exit 1
# Renamed into place: gui-v2 watches the folder and must only ever see a whole file.
cp "$pkg/plugin/Afterburner.json" "$app/gui-v2/.Afterburner.json.new" || exit 1
mv -f "$app/gui-v2/.Afterburner.json.new" "$app/gui-v2/Afterburner.json" || exit 1
ln -sfn /data/apps/available/Afterburner "$link" || exit 1
echo "Heater tab installed ($version)"
