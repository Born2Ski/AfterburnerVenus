#!/bin/sh
# Tests ../../install-tab.sh in a test folder that stands for the GX's /.   Run from dev/: sh plugin/test/install_tab_test.sh
cd "$(dirname "$0")/../.." || exit 1
tool=$(pwd)/../install-tab.sh
gx=$(pwd)/.test-tmp/gx
fails=0
check() { if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; fails=$((fails + 1)); fi; }
fresh() { rm -rf "$gx"; mkdir -p "$gx/opt/victronenergy"; echo "$1" > "$gx/opt/victronenergy/version"; [ -n "$2" ] && mkdir -p "$gx/$2"; return 0; }
app=$gx/data/apps/available/Afterburner
json=$app/gui-v2/Afterburner.json
link=$gx/data/apps/enabled/Afterburner
ours() { [ -L "$link" ] && [ "$(readlink "$link")" = /data/apps/available/Afterburner ] && cmp -s "$json" ../plugin/Afterburner.json; }

fresh v3.85 opt/victronenergy/gui-v2
check "v3.85: not installed, says why" '"$tool" install "$gx" | grep -q "needs Venus OS v3.90" && [ ! -e "$app" ] && [ ! -e "$link" ]'
fresh "v3.90-beta19" var/www/venus/gui-v2
check "v3.90-beta19, New UI only in Remote Console (Pi 2): installed" '"$tool" install "$gx" | grep -q "installed (v3.90-beta19)" && ours'
check "installed again: still one whole file, no leftovers" '"$tool" install "$gx" >/dev/null && ours && [ "$(ls -A "$app/gui-v2")" = Afterburner.json ]'
fresh "v3.90~19" opt/victronenergy/gui-v2
check "v3.90~19 (old beta naming), local New UI: installed" '"$tool" install "$gx" >/dev/null && ours'
check "remove: link and folder gone" '"$tool" remove "$gx" | grep -q removed && [ ! -e "$app" ] && [ ! -L "$link" ]'
check "remove again: nothing to do" '"$tool" remove "$gx"; [ $? -eq 0 ] && [ ! -e "$app" ]'
fresh v3.91 opt/victronenergy/gui-v2
"$tool" install "$gx" >/dev/null
echo v3.85 > "$gx/opt/victronenergy/version"
check "Venus OS back to v3.85: the tab is taken away" '"$tool" install "$gx" >/dev/null && [ ! -e "$app" ] && [ ! -L "$link" ]'
fresh v3.90 ""
check "no New UI: not installed" '"$tool" install "$gx" | grep -q "no New UI" && [ ! -e "$app" ]'
fresh v3.90 opt/victronenergy/gui-v2
mkdir -p "$gx/data/apps/enabled" "$gx/data/apps/available/Other" && ln -s /data/apps/available/Other "$link"
check "someone else's link: left alone, install fails" '! "$tool" install "$gx" >/dev/null && [ "$(readlink "$link")" = /data/apps/available/Other ]'
check "someone else's link: remove leaves it" '"$tool" remove "$gx" >/dev/null && [ "$(readlink "$link")" = /data/apps/available/Other ]'
rm -rf "$gx"
[ $fails -eq 0 ] && echo "ALL PASSED" || echo "$fails FAILED"
