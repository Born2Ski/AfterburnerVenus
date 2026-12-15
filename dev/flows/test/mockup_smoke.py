#!/usr/bin/env python3
"""Runs the generated mockup's script in jsc with a tiny fake DOM and fake clock, then checks the screen HTML.
Run from the flows folder:  python3 -I test/mockup_smoke.py
"""
import re, subprocess, os
HERE = os.path.dirname(os.path.abspath(__file__))
JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"
html = open(os.path.join(HERE, "..", "..", "design", "switch-pane-mockup.html"), encoding="utf-8").read()
script = re.search(r"<script>(.*)</script>", html, re.S).group(1)

prelude = r"""
let NOW = Date.UTC(2026, 11, 7, 12, 0, 0); const RealDate = Date;   // a real date: clock sync is allowed
class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } }
Date = FakeDate;
let timers = [], tid = 0;
function setTimeout(fn, ms) { const t = { id: ++tid, fn, at: NOW + (ms || 0) }; timers.push(t); return t.id; }
function clearTimeout(id) { timers = timers.filter((t) => t.id !== id); }
function setInterval(fn, ms) { const t = { id: ++tid, fn, at: NOW + ms, every: ms }; timers.push(t); return t.id; }
function advance(ms) {
  const end = NOW + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at);
    const t = timers[0];
    if (!t || t.at > end) { break; }
    NOW = t.at;
    if (t.every) { t.at += t.every; } else { timers.shift(); }
    t.fn();
  }
  NOW = end;
}
function el(id) {
  return { id, innerHTML: '', textContent: '', hidden: false, style: {}, dataset: {}, children: [], checked: false,
    clientWidth: 900, classList: { toggle() {} }, addEventListener() {}, prepend(c) { this.children.unshift(c); },
    get lastChild() { return this.children[this.children.length - 1] || { remove() {} }; },
    querySelector() { return null; }, querySelectorAll() { return []; }, scrollLeft: 0, getBoundingClientRect() { return { left: 0, width: 300 }; } };
}
const ELS = {};
const document = { getElementById: (id) => (ELS[id] = ELS[id] || el(id)), querySelectorAll: () => [],
  createElement: () => ({ innerHTML: '', lastChild: { textContent: '' }, remove() {} }) };
const window = { addEventListener() {} };
"""

checks = r"""
let fails = 0;
const ok = (name, c) => { print((c ? 'PASS  ' : 'FAIL  ') + name); if (!c) fails++; };
const screen = () => document.getElementById('cards').innerHTML;
advance(5000);
ok('three cards rendered', (screen().match(/class="card"/g) || []).length === 3);
ok('details card: sensor 2 shown, sensor 3 (not fitted) hidden', screen().indexOf('Sensor 2') >= 0 && screen().indexOf('Sensor 3') < 0);
ok('reserved label shown as Open', /07\. Input 1[\s\S]*?State[\s\S]*?Open/.test(screen()));
ok('row names numbered as in layout', screen().indexOf('01. Diesel Heater') >= 0 && screen().indexOf('02. Heat Target') >= 0);
ok('Power hidden in thermostat mode', screen().indexOf('Heat Power') < 0);
ok('status shows Stopped', /Heater Activity[\s\S]*?Stopped/.test(screen()));
ok('cabin shown as Temperature', /03\. Cabin[\s\S]*?Temperature[\s\S]*?°C/.test(screen()));
setSwitch('heater', 1); advance(40000);
ok('heater runs after tapping On', /Heater Activity[\s\S]*?Running/.test(screen()));
ok('fuel rate in L/h', /Fuel Use[\s\S]*?Rate[\s\S]*?\d\.\d\d L\/h/.test(screen()));
setSwitch('mode', 1); advance(8000);
ok('fixed mode: Power shown, Target hidden', screen().indexOf('Heat Power') >= 0 && screen().indexOf('Heat Target') < 0);
setSwitch('mode', 0); advance(8000);
ok('back to thermostat: Target shown', screen().indexOf('Heat Target') >= 0 && screen().indexOf('Heat Power') < 0);
runSim({ sim: 'fault' }); advance(3000);
ok('fault shows E-08 in Heater Activity', /Heater Activity[\s\S]*?E-08 Flame out/.test(screen()));
runSim({ sim: 'offline' }); advance(3000);
ok('offline: one card with only Offline', (screen().match(/class="card"/g) || []).length === 1 && /Offline/.test(screen()) && screen().indexOf('Diesel Heater') < 0);
runSim({ sim: 'online' }); advance(5000);
ok('online again: all three cards back', (screen().match(/class="card"/g) || []).length === 3);
const sends = ELS.log.children.length;
ok('log has entries', sends > 3);
print(fails ? fails + ' FAILED' : 'ALL PASSED');
"""
preview_checks = r'''
let fails = 0;
const ok = (name, c) => { print((c ? 'PASS  ' : 'FAIL  ') + name); if (!c) fails++; };
const screen = () => document.getElementById('cards').innerHTML;
const logged = (re) => ELS.log.children.some((c) => re.test(c.lastChild.textContent));
advance(5000);
// ---- Options cards (plan §4.3): the real flow code behind the built rows ----
ok('options: Heating row 04 is Options; Frost Mode not on the Heating card', screen().indexOf('04. Options') >= 0 && screen().indexOf('Frost Mode') < 0);
setSwitch('options', 1); advance(1000);
ok('options: Options card with the three Details switches and Sync Heater Clock',
   /04\. Options<\/h3>[\s\S]*01\. Frost Mode Details[\s\S]*02\. Schedule Details[\s\S]*03\. Delayed Start\/Stop Details[\s\S]*04\. Sync Heater Clock/.test(screen()));
setSwitch('frostopen', 1); advance(1000);
ok('frost: two-column card with the real Frost Mode switch and the heater settings (4 °C, target 8 °C)',
   /card wide"><h3><span class="dev"><\/span>05\. Frost Mode<\/h3>[\s\S]*data-role="frost"[\s\S]*02\. Start Below[\s\S]*4 °C[\s\S]*04\. Target[\s\S]*8 °C/.test(screen()));
setSwitch('froston', 5); advance(3000);
ok('frost: Start Below 6 °C sent as the heater web page does', logged(/JSONin\s+\{"FrostOn":6,"NVsave":8861\}/) && /02\. Start Below[\s\S]*?6 °C/.test(screen()));
setSwitch('schedopen', 1); advance(1000);
ok('schedule: opens, Frost Mode card closes (one at a time), timer 1 summary, Saved',
   screen().indexOf('06. Schedule<') >= 0 && screen().indexOf('05. Frost Mode<') < 0 && screen().indexOf('1 · 07:00–08:30 Mon–Fri') >= 0 && /Status[\s\S]*?Saved/.test(screen()));
setSwitch('tmrstart', 72); setSwitch('tmrdays', 4); advance(1000);
ok('schedule: an edit is only a draft (Not saved)', /Status[\s\S]*?Not saved/.test(screen()));
setSwitch('tmrsave', 1); advance(300); setSwitch('tmrsave', 0); advance(3000);
ok('schedule: Save; the heater refuses the overlap: Overlaps timer 2', /Status[\s\S]*?Overlaps timer 2/.test(screen()));
setSwitch('tmrdays', 3); setSwitch('tmrstart', 28); advance(500); setSwitch('tmrsave', 1); advance(300); setSwitch('tmrsave', 0); advance(3000);
ok('schedule: saved again', /Status[\s\S]*?Saved/.test(screen()));
setSwitch('delayopen', 1); advance(1000);
ok('delay: opens (Schedule closes), the stopped heater offers Start in', screen().indexOf('07. Delayed Start/Stop<') >= 0 && screen().indexOf('06. Schedule<') < 0 && screen().indexOf('01. Start in') >= 0);
setSwitch('delaystart', 1); advance(3000);
ok('delay: Start in 15 min sent (Awake 15), Time Left shown', logged(/JSONin\s+\{"Awake":15\}/) && /Time Left[\s\S]*?1[45] min/.test(screen()));
runSim({ sim: 'delayend' }); advance(70000);
ok('delay: countdown over, the heater starts itself', !/Heater Activity[\s\S]*?Stopped/.test(screen()) && screen().indexOf('Time Left') < 0);
setSwitch('clocksync', 1); advance(2000);
ok('clock: Sync Heater Clock sets the heater clock; its name shows the heater time',
   logged(/JSONin\s+\{"DateTime":"\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d"\}/) && /04\. Sync Heater Clock · heater \d\d:\d\d/.test(screen()));
advance(330000);
ok('options: everything closes 5 min after the last touch', screen().indexOf('04. Options</h3>') < 0 && screen().indexOf('Details') < 0);
print(fails ? fails + ' FAILED' : 'ALL PASSED');
'''
path = os.path.join(HERE, "_mockup_run.js")
for part in (checks, preview_checks):          # the design preview (plan §4.3) runs on a fresh page
    with open(path, "w", encoding="utf-8") as f:
        f.write(prelude + "\n(function(){\n" + script + "\n" + part + "\n})();\n")
    try:
        r = subprocess.run([JSC, path], capture_output=True, text=True)
        print(r.stdout + r.stderr)
    finally:
        os.remove(path)
