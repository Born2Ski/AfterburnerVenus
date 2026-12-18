// Runs the three function nodes FROM THE BUILT afterburner.json against fake switches and a fake broker.
// Run from the flows folder after build_flows.py:  jsc test/harness.js   (jsc = macOS JavaScriptCore shell)
// The fake clock starts on 7 Dec 2026 (a real date, so clock sync is allowed), with the same 15 s / 2 s tick phase as before.
let clock = Date.UTC(2026, 11, 7, 12, 0, 0) + 10000;
const RealDate = Date;
function FakeDate(...a) { return a.length ? new RealDate(...a) : new RealDate(clock); }
FakeDate.now = () => clock;
let timers = [];
const fakeSetTimeout = (fn, ms) => { const t = { fn: fn, at: clock + ms }; timers.push(t); return t; };
const fakeClearTimeout = (t) => { timers = timers.filter((x) => x !== t); };

const FLOW = JSON.parse(read('afterburner.json'));
const byName = (n) => FLOW.find((x) => x.name === n);
const byId = (id) => FLOW.find((x) => x.id === id);
function load(name) {
    return new Function('msg', 'flow', 'context', 'node', 'setTimeout', 'clearTimeout', 'Date', byName(name).func);
}
// Output i of 'heater -> screen' goes to the node named ab-<role>, or to the MQTT out.
const ROLE_OF = byName('heater → screen').wires.map((port) => {
    const n = byId(port[0]);
    return n.type === 'mqtt out' ? 'mqtt' : n.name.replace(/^ab-/, '');
});
function ctx() { const m = {}; return { get: (k) => m[k], set: (k, v) => { m[k] = v; } }; }

const flow = ctx();
const sent = [];                 // every MQTT message published by the flow (not the simulator)
const queue = [];
let simAlive = true;

const fHeater = load('heater → screen'), fUi = load('screen → heater'), fSim = load('pretend Afterburner');
const cHeater = ctx(), cUi = ctx(), cSim = ctx();

// Models the Victron virtual switch: input is queued until the node has connected to D-Bus, then the
// queue is applied and the node emits its current value once (victron-virtual-dbus-helpers.js).
function Sw(name, label, value) {
    this.name = name; this.label = label; this.value = value; this.settings = {}; this.connectAt = 0; this.q = null;
}
Sw.prototype.emit = function () {             // a touch goes to the function the switch is wired to
    const v = this.value, run = this.toOpt ? runOpt : runUi;
    queue.push(() => run({ topic: this.name + '/' + this.label, payload: v }));
};
Sw.prototype.set = function (v, silent) {
    if (v === this.value) { return; }
    this.value = v;
    if (!silent) { this.emit(); }
};
Sw.prototype.apply = function (p, silent) {
    if (typeof p !== 'object') { this.set(p, silent); return; }
    Object.keys(p).forEach((k) => {
        if (/\/(State|Dimming)$/.test(k)) { this.set(p[k], silent); } else { this.settings[k.split('/').pop()] = p[k]; }
    });
};
Sw.prototype.input = function (p) {
    this.writes = (this.writes || 0) + 1;
    if (this.deaf) { return; }                    // a write the switch never takes (lost)
    if (this.q) { this.q.push(p); return; }
    this.apply(p, false);
};
// lose: the writes made before it connects are lost, so it reports the value it remembered.
Sw.prototype.connectLate = function (atMs, lose) { this.connectAt = clock + atMs; this.q = []; this.lose = !!lose; };
Sw.prototype.poll = function () {
    if (this.q && clock >= this.connectAt) {
        const q = this.q; this.q = null;
        if (!this.lose) { q.forEach((p) => this.apply(p, true)); }
        this.emit();                              // emitInitialSwitchOutputs
    }
};
const W = {
    heater: new Sw('ab-heater', 'state', 0), target: new Sw('ab-target', 'temperature', 20),
    power: new Sw('ab-power', 'value', 50), mode: new Sw('ab-mode', 'selected', 0), frost: new Sw('ab-frost', 'state', 0)
};
const ind = {};                  // indicator values by role
const SHOW_IN = 'GenericInput/0/Settings/ShowUIInput';
const indVis = {};               // indicator "Show" setting written by the flow (unset = as built: value rows hidden)
const everShown = {};
const shown = (r) => indVis[r] === 2;
const order = [W.heater, W.target, W.power, W.mode, W.frost];
// Options cards (plan §4.3): every other switch of the built flow, wired to the 'options' function.
const OPT_NODE = byName('options → screen and heater');
const fOpt = OPT_NODE ? load('options → screen and heater') : null, cOpt = ctx();
const OPT_ROLE_OF = OPT_NODE ? OPT_NODE.wires.map((port) => {
    const n = byId(port[0]);
    return n.type === 'mqtt out' ? 'mqtt' : n.name.replace(/^ab-/, '');
}) : [];
const OUT_LABEL = { 0: 'state', 1: 'state', 3: 'temperature', 6: 'selected', 7: 'value' };
FLOW.filter((n) => n.type === 'victron-virtual-switch').forEach((n) => {
    const role = n.name.replace(/^ab-/, '');
    if (!W[role]) { W[role] = new Sw(n.name, OUT_LABEL[n.switch_1_type], 0); order.push(W[role]); }
    W[role].toOpt = OPT_NODE && n.wires[1][0] === OPT_NODE.id;
});
const indLabels = {}, indNames = {};

function publishFromFlow(m) { sent.push(m); queue.push(() => { if (simAlive && m.topic.indexOf('AfterburnerSIM/') === 0) { runSim(m); } }); }
function nodeFor(onSend) { return { status: () => {}, send: onSend }; }

function handleHeaterOut(outs, roleOf) {
    if (!outs) { return; }
    outs.forEach((list, i) => {
        if (!list) { return; }
        const role = (roleOf || ROLE_OF)[i];
        list.forEach((m) => {
            if (W[role]) { W[role].input(m.payload); }
            else if (role === 'mqtt') { publishFromFlow(m); }
            else {
                const p = m.payload;
                if (p === null || typeof p !== 'object') { ind[role] = p; }
                else {
                    if ('Value' in p) { ind[role] = p.Value; }
                    if (SHOW_IN in p) { indVis[role] = p[SHOW_IN]; if (p[SHOW_IN] === 2) { everShown[role] = true; } }
                    if ('GenericInput/0/Settings/Labels' in p) { indLabels[role] = p['GenericInput/0/Settings/Labels']; }
                    if ('GenericInput/0/Settings/CustomName' in p) { indNames[role] = p['GenericInput/0/Settings/CustomName']; }
                }
            }
        });
    });
}
function runHeater(m) { handleHeaterOut(fHeater(m, flow, cHeater, nodeFor(() => {}), fakeSetTimeout, fakeClearTimeout, FakeDate)); }
function uiSend(a) {                       // like Node-RED: a list on one output is sent message by message, in order
    if (a[0]) { [].concat(a[0]).forEach(publishFromFlow); }
    if (a[1]) { queue.push(() => runHeater(a[1])); }
}
function runUi(m) { fUi(m, flow, cUi, nodeFor(uiSend), fakeSetTimeout, fakeClearTimeout, FakeDate); }
function runOpt(m) { if (fOpt) { handleHeaterOut(fOpt(m, flow, cOpt, nodeFor(() => {}), fakeSetTimeout, fakeClearTimeout, FakeDate), OPT_ROLE_OF); } }
function runSim(m) {
    const r = fSim(m, flow, cSim, nodeFor(() => {}), fakeSetTimeout, fakeClearTimeout, FakeDate);
    (r[0] || []).forEach((p) => queue.push(() => {       // the mqtt-in nodes feed both functions, heater code first
        runHeater({ topic: p.topic, payload: p.payload, retain: false });
        runOpt({ topic: p.topic, payload: p.payload, retain: false });
    }));
}
function drain() { while (queue.length) { queue.shift()(); } }
function advance(ms) {                     // move the clock; sim ticks every 2 s, flow ticks every 15 s
    const end = clock + ms;
    while (clock < end) {
        clock += 1000;
        const due = timers.filter((t) => t.at <= clock); timers = timers.filter((t) => t.at > clock);
        due.forEach((t) => t.fn());
        if (clock % 2000 === 0 && simAlive) { runSim({ sim: 'tick' }); }
        if (clock % 15000 === 0) { runHeater({ topic: '_tick' }); runOpt({ topic: '_tick' }); }
        order.forEach((sw) => sw.poll());
        drain();
    }
}
let fails = 0;
const VALUE_ROLES = ROLE_OF.filter((r) => r !== 'mqtt' && r !== 'status' && !W[r]);
// Cabin temperature: its own row, or (target_shows_room) the Measurement inside the Heat Target row.
const ROOM_ROW = ROLE_OF.indexOf('room') >= 0;
const HAS_MODE = ROLE_OF.indexOf('mode') >= 0;     // Mode switch on a card (off since 2026-12-06)
const HAS_FROST = ROLE_OF.indexOf('frost') >= 0;   // Frost Mode switch on a card
print('build: ' + (HAS_MODE ? 'with' : 'without') + ' Mode, ' + (HAS_FROST ? 'with' : 'without') + ' Frost Mode');
// (Cabin inside Heat Target when target_shows_room; the Cabin row itself is hidden while not running, its value stays.)
const room = () => (typeof W.target.settings.Measurement === 'number' ? W.target.settings.Measurement : ind.room);
const SWAP = ROLE_OF.indexOf('glowp') >= 0 && ROOM_ROW;   // Glow Plug power while not running, Cabin while running
const UI_BUILT = JSON.parse(byName('heater → screen').func.match(/const UI = (\{.*\}); \/\/ @build/)[1]);
const HIDDEN_ROWS = UI_BUILT.hiddenRows || [];             // rows on a hidden card: never shown
function check(name, cond) { print((cond ? 'PASS  ' : 'FAIL  ') + name); if (!cond) { fails += 1; } }
const cmds = (re) => sent.filter((m) => re.test(m.topic + ' ' + m.payload));
// What was sent since message n, without the reads (Refresh, once a minute; TQuery) and the clock.
const commandsSince = (n) => sent.slice(n).filter((m) => !/cmd\/Refresh$/.test(m.topic) && !/^\{"(TQuery|DateTime)"/.test(m.payload))
    .map((m) => m.topic.replace('AfterburnerSIM/', '') + ' ' + m.payload).join(', ');
const user = (sw, v) => { sw.set(v); drain(); };
// Options cards (plan §4.3)
const OPT = !!OPT_NODE;
const CONF = OPT ? JSON.parse(OPT_NODE.func.match(/const CONF = (\{.*\}); \/\/ @build/)[1]) : { cards: [] };
const FROST_OPT = (UI_BUILT.optionsVis || []).indexOf('frost') >= 0;     // Frost Mode lives on a card the options code opens
const cardRows = (opener) => CONF.cards.find((c) => c.opener === opener).rows;
const visible = (r) => (W[r] ? W[r].settings.ShowUIControl === 2 : indVis[r] === 2);
const allClosed = () => CONF.cards.every((c) => c.rows.every((r) => !visible(r)));
const commands = () => sent.filter((m) => /JSONin$/.test(m.topic) && !/^\{"TQuery":\d+\}$/.test(m.payload));   // all but reads

// 1. Boot. The Heater switch remembered "on" and connects late (45 s, slow Pi 2), after the 30 s guard.
//    The Mode switch remembered "Fixed" and reports it at once. The heater itself is off, in thermostat mode.
//    Frost Mode remembered ON (the dangerous direction: frost lets the heater start itself); the heater has it off.
W.heater.value = 1; W.heater.connectLate(45000);
runHeater({ topic: '_tick' }); runOpt({ topic: '_tick' });
if (HAS_MODE) {
    W.mode.value = 1;
    queue.push(() => runUi({ topic: 'ab-mode/selected', payload: 1 }));   // persisted value emitted at start
}
if (HAS_FROST) {
    W.frost.value = 1;
    queue.push(() => runUi({ topic: 'ab-frost/state', payload: 1 }));     // persisted value emitted at start
}
if (OPT) {
    // Remembered on the Pi: Options open, a 30 min delayed start, Start Below 10 °C.
    // None of them may reach the heater (a delay would start it later).
    [['options', 1], ['delaystart', 2], ['froston', 9]].forEach((x) => {
        W[x[0]].value = x[1];
        queue.push(() => runOpt({ topic: W[x[0]].name + '/' + W[x[0]].label, payload: x[1] }));
    });
}
[W.target, W.power].forEach((sw) => sw.emit());   // the other switches report their remembered value at once
runSim({ sim: 'online' }); drain();
if (OPT) { advance(4000); user(W.tmrsave, 1); user(W.tmrsave, 0); }   // a Save press during the start-up guard
advance(OPT ? 36000 : 40000);
check('boot: Heater switch not connected yet at 40 s', W.heater.q !== null);
advance(20000);
check('boot: no Run command although the late switch remembered ON', cmds(/cmd\/Run/).length === 0);
check('boot: no JSONin command (mode, frost, delay, timer) although switches remembered other values; only timer reads',
    commands().length === 0);
if (OPT) {
    check('boot: the heater\'s 14 timers are read (TQuery 1-14), once', cmds(/JSONin \{"TQuery":\d+\}/).length === 14);
    check('boot: remembered Options/delay/Start Below put back: Options closed, delay Off, Start Below 4 °C',
        W.options.value === 0 && W.delaystart.value === 0 && W.froston.value === 3);
    check('boot: Options row shown, the four new cards hidden', visible('options') && allClosed());
}
if (HAS_MODE) { check('boot: Mode follows the heater (Thermostat)', W.mode.value === 0); }
if (HAS_FROST) { check('boot: Frost Mode follows the heater (off), nothing sent', W.frost.value === 0 && cmds(/Frost/).length === 0); }
check('boot: switch follows the heater (off)', W.heater.value === 0);
check('boot: Refresh was sent', cmds(/cmd\/Refresh/).length >= 1);
check('boot: thermostat mode shows Target, hides Power', W.target.settings.ShowUIControl === 2 && W.power.settings.ShowUIControl === 0);
check('boot: Target range = screen limit 7-25 narrowed by heater TempMin 8 -> 8..25', W.target.settings.DimmingMin === 8 && W.target.settings.DimmingMax === 25 && W.target.settings.StepSize === 0.5);
check('boot: sensor 3 (not fitted) stays blank, sensor 2 shown', ind.temp3 == null && typeof ind.temp2 === 'number');
const STOP_HIDDEN = UI_BUILT.stoppedHiddenRows || [];      // card 02: hidden while Stopped
check('boot (heater Stopped): the Heater status card is hidden (all its rows off); sensor 3 (not fitted) hidden',
    STOP_HIDDEN.length > 0 && STOP_HIDDEN.every((r) => !shown(r)) && !shown('temp3'));

// 2. Start from the screen.
user(W.heater, 1); advance(3000);
if (SWAP) {
    check('glow plug heating: Glow Plug power shown (A x V = 8.6 x 11.5 = 98.9 W), Cabin row hidden but its value there (Heater tab)',
        ind.glowp === 98.9 && typeof ind.room === 'number' && shown('glowp') && !shown('room'));
    check('starting: the Heater status card is back (Heater Body, Fan, Altitude shown)', shown('body') && shown('fan') && shown('altitude'));
}
advance(27000);
if (SWAP) {
    check('running: Cabin row shows the cabin temperature, Glow Plug power row empty and hidden',
        typeof ind.room === 'number' && ind.glowp === null && shown('room') && !shown('glowp'));
}
// An indicator node restarted on its own comes back hidden: the flow puts it back within a minute.
indVis.altitude = 0; let beforeR = sent.length; advance(61000);
check('a row reset to hidden (node restart) is shown again within a minute, nothing sent to the heater',
    shown('altitude') && sent.filter((m, i) => i >= beforeR && !/Refresh/.test(m.topic)).length === 0);
check('start: exactly one Run 1 sent', cmds(/cmd\/Run 1/).length === 1);
check('start: state indicator reaches Running (5)', ind.status === 5);
check('running: cabin (' + (ROOM_ROW ? 'own row' : 'inside Heat Target') + ') and fuel rate shown, fuel rate in L/h',
    typeof room() === 'number' && ind.fuelrate > 0 && ind.fuelrate < 1);
if (ROLE_OF.indexOf('glowp') >= 0) {          // worked out by the flow, not sent by the heater
    runHeater({ topic: 'AfterburnerSIM/sts/GlowCurrent', payload: '8' });
    runHeater({ topic: 'AfterburnerSIM/sts/GlowVoltage', payload: '11.5' }); drain();
    if (SWAP) {
        check('running: glow plug values arrive (8 A, 11.5 V) but the power row stays empty', ind.glowp === null && ind.glowa === 8 && ind.glowv === 11.5);
    } else {
        check('glow plug power = A x V (8 A x 11.5 V = 92 W)', ind.glowp === 92 && ind.glowa === 8 && ind.glowv === 11.5);
    }
    runHeater({ topic: 'AfterburnerSIM/sts/GlowCurrent', payload: '0' }); drain();
    check('glow plug power follows a new current (0 A -> 0 W, or still empty while running)', ind.glowp === (SWAP ? null : 0));
}

// 3. Setpoint changed on the heater itself.
let before = sent.length;
runSim({ topic: 'AfterburnerSIM/cmd/TempDesired', payload: '25' }); drain(); advance(8000);
check('external change: Target follows (25)', W.target.value === 25);
check('external change: flow sent nothing back', commandsSince(before) === '');
runSim({ topic: 'AfterburnerSIM/cmd/TempDesired', payload: '30' }); drain(); advance(8000);
check('heater set to 30 elsewhere: slider shows 30, range stretched to 30', W.target.value === 30 && W.target.settings.DimmingMax === 30);
check('heater set to 30: flow does NOT pull the heater down to 25', commandsSince(before) === '');
runSim({ topic: 'AfterburnerSIM/cmd/TempDesired', payload: '25' }); drain(); advance(8000);
check('heater back to 25: range shrinks back to 25', W.target.settings.DimmingMax === 25);

// 4. Drag the slider: three quick values.
before = sent.length;
user(W.target, 21); user(W.target, 22); user(W.target, 23); advance(8000);
check('slider: one TempDesired command, the last value', commandsSince(before) === 'cmd/TempDesired 23');
before = sent.length;
user(W.target, 22); user(W.target, 23); advance(8000);
check('slider dragged away and back within 700 ms: nothing sent', sent.length === before && W.target.value === 23);

// 5. Fixed mode: from the Mode switch if it is on a card, else set on the heater itself (Heat Power must still work).
if (HAS_MODE) {
user(W.mode, 1); advance(8000);
check('mode: JSONin with Thermostat 0 and NVsave', cmds(/JSONin \{"Thermostat":0,"NVsave":8861\}/).length === 1);
check('mode: Power shown, Target hidden', W.power.settings.ShowUIControl === 2 && W.target.settings.ShowUIControl === 0);
check('mode: Power slider shows 56 % for demand 23', W.power.value === 56);
user(W.power, 57); advance(8000);
check('power: 57 % (same demand 23) sends nothing and snaps back to 56 %', cmds(/cmd\/TempDesired/).length === 1 && W.power.value === 56);
user(W.power, 100); advance(8000);
check('power: 100 % sends demand 35', cmds(/cmd\/TempDesired 35/).length === 1);
user(W.mode, 0); advance(8000);
check('mode back: Target shown again', W.target.settings.ShowUIControl === 2 && W.power.settings.ShowUIControl === 0);
check('mode back: JSONin restores the last setpoint (23), not power 35 as 35 °C', cmds(/JSONin \{"Thermostat":1,"TempDesired":23,"NVsave":8861\}/).length === 1);
check('mode back: Heat Target shows 23 within 8..25', W.target.value === 23 && W.target.settings.DimmingMax === 25);
user(W.mode, 1); advance(8000);
check('to fixed again: JSONin restores the last power (35 = 100 %)', cmds(/JSONin \{"Thermostat":0,"TempDesired":35,"NVsave":8861\}/).length === 1 && W.power.value === 100);
user(W.mode, 0); advance(8000);
} else {
    runSim({ topic: 'AfterburnerSIM/JSONin', payload: '{"Thermostat":0}' }); drain(); advance(8000);
    check('fixed (set on the heater): Power shown, Target hidden', W.power.settings.ShowUIControl === 2 && W.target.settings.ShowUIControl === 0);
    check('fixed (set on the heater): Power slider shows 56 % for demand 23', W.power.value === 56);
    user(W.power, 100); advance(8000);
    check('power: 100 % sends demand 35', cmds(/cmd\/TempDesired 35/).length === 1);
    runSim({ topic: 'AfterburnerSIM/JSONin', payload: '{"Thermostat":1,"TempDesired":23}' }); drain(); advance(8000);
    check('thermostat (set on the heater): Target shown again with 23', W.target.settings.ShowUIControl === 2 && W.power.settings.ShowUIControl === 0 && W.target.value === 23);
    check('no mode command ever sent without a Mode switch', cmds(/Thermostat/).length === 0);
}

// 5b. Frost Mode: a touch sends the heater's FrostCommand wrapper, in order; the switch then follows the heater.
if (HAS_FROST) {
    before = sent.length;
    user(W.frost, 1); advance(8000);
    check('frost on: FrostCommand 1 + FrostEnable 1, then FrostCommand 0, nothing else',
        sent.length === before + 2 && sent[before].payload === '{"FrostCommand":1,"FrostEnable":1}' && sent[before + 1].payload === '{"FrostCommand":0}'
        && sent[before].topic === 'AfterburnerSIM/JSONin' && sent[before].retain === false);
    check('frost on: switch stays on (heater reports FrostEnable 1)', W.frost.value === 1);
    before = sent.length;
    user(W.frost, 0); advance(8000);
    check('frost off: FrostEnable 0 sent, switch off', sent.length === before + 2 && sent[before].payload === '{"FrostCommand":1,"FrostEnable":0}' && W.frost.value === 0);
    runSim({ topic: 'AfterburnerSIM/JSONin', payload: '{"FrostEnable":1}' }); drain(); advance(8000);
    check('frost changed on the heater: switch follows, nothing sent back', W.frost.value === 1 && sent.length === before + 2);
    runSim({ topic: 'AfterburnerSIM/JSONin', payload: '{"FrostEnable":0}' }); drain(); advance(8000);
}

// 6. Stop, then try to start while cooling: heater refuses, screen must fall back to off.
user(W.heater, 0); advance(6000);
if (SWAP) { check('stopping: back to Glow Plug power, Cabin row hidden but its value there', typeof ind.glowp === 'number' && typeof ind.room === 'number' && shown('glowp') && !shown('room')); }
user(W.heater, 1); advance(8000);
check('cooling: start request relayed', cmds(/cmd\/Run 1/).length === 2);
check('cooling: switch returns to off when the heater does not start', W.heater.value === 0);
advance(60000);

// 7. Fault, then cleared by a new start.
runSim({ sim: 'fault' }); drain(); advance(4000);
check('fault: Status shows E-08 flame out (21)', ind.status === 21);
user(W.heater, 1); advance(30000);
check('fault: new start clears the error, Status back to Running', ind.status === 5);
user(W.heater, 0); advance(90000);
check('stopped again after cooling: the Heater status card is hidden', STOP_HIDDEN.every((r) => !shown(r)));

// 7b. Options cards (plan §4.3). The heater is stopped and cooled.
if (OPT) {
    let b = sent.length;
    user(W.options, 1); advance(2000);
    check('options: the Options card shows its four rows, the detail cards stay hidden',
        cardRows('options').every(visible) && ['frostopen', 'schedopen', 'delayopen'].every((o) => cardRows(o).every((r) => !visible(r))));
    check('options: opening cards sends nothing to the heater', sent.length === b);

    // Frost Mode card: the heater's own values (4 °C, rise 4, max 29, soak 15 min, always allowed).
    user(W.frostopen, 1); advance(2000);
    check('frost card: Frost Mode switch, start below 4 °C, stop at target 8 °C, soak 15 min, always (Until hidden)',
        visible('frost') && W.froston.value === 3 && W.frostmode.value === 0 && W.frosttarget.value === 6
        && W.frostsoak.value === 3 && W.frostfrom.value === 0 && !visible('frostuntil'));
    check('frost card: max power 29 (78 %, between two steps) shown as an extra entry "78 %"',
        W.frostmax.value === 10 && W.frostmax.settings.Labels[10] === '78 %');
    check('frost card: the opener name carries the state ("· off")', /Frost Mode Details · off$/.test(W.frostopen.settings.CustomName));
    b = sent.length;
    user(W.froston, 5); advance(4000);
    check('frost: Start Below 6 °C sends the FrostCommand wrapper, FrostOn 6 with NVsave, wrapper off',
        JSON.stringify(sent.slice(b).map((m) => m.payload)) === JSON.stringify(['{"FrostCommand":1,"FrostEnable":0}', '{"FrostOn":6,"NVsave":8861}', '{"FrostCommand":0}']));
    check('frost: the target moves with the start (6 + 4 = 10 °C)', W.froston.value === 5 && W.frosttarget.value === 8);
    b = sent.length;
    user(W.frosttarget, 2); advance(4000);                          // 4 °C: not above the start
    check('frost: a target not above the start is not sent and snaps back', commandsSince(b) === '' && W.frosttarget.value === 8);
    user(W.frostfrom, 81); advance(4000);                           // 20:00
    check('frost: Allowed From 20:00 sends FrostStart/FrostStop (until 12 h later), Allowed Until appears at 08:00',
        cmds(/"FrostStart":"20:00","FrostStop":"08:00"/).length === 1 && visible('frostuntil') && W.frostuntil.value === 32);
    user(W.frostfrom, 0); advance(4000);
    check('frost: back to Always, Allowed Until hidden', W.frostfrom.value === 0 && !visible('frostuntil'));
    user(W.froston, 3); advance(4000);

    // Schedule card. Opening it closes the Frost Mode card (one detail card at a time).
    user(W.schedopen, 1); advance(2000);
    check('schedule: opening it closes the Frost Mode card; all eight rows shown',
        W.frostopen.value === 0 && !visible('froston') && !visible('frost') && cardRows('schedopen').every(visible));
    check('schedule: timer 1 as the heater has it (Start and stop, 07:00-08:30, Mon-Fri, usual setpoint), Saved',
        W.tmrsel.value === 0 && W.tmraction.value === 0 && W.tmrstart.value === 28 && W.tmrstop.value === 34
        && W.tmrdays.value === 3 && W.tmrtemp.value === 0 && ind.tmrstatus === 0);
    check('schedule: the timer list shows summaries',
        W.tmrsel.settings.Labels[0] === '1 · 07:00–08:30 Mon–Fri' && W.tmrsel.settings.Labels[1] === '2 · 17:00–22:00 Sat–Sun'
        && W.tmrsel.settings.Labels[2] === '3 · off');
    check('schedule: Schedule Details shows the next start (Tue 07:00)', /Schedule Details · next Tue 07:00$/.test(W.schedopen.settings.CustomName));
    b = sent.length;
    user(W.tmrstart, 72); user(W.tmrdays, 4); advance(2000);        // 18:00, Sat-Sun
    check('schedule: edits are a draft: Not saved, nothing sent', ind.tmrstatus === 1 && sent.length === b);
    user(W.tmraction, 1); advance(1000);
    check('schedule: Stop only hides Start', !visible('tmrstart') && visible('tmrstop'));
    user(W.tmraction, 0); advance(1000);
    user(W.tmrsave, 1); user(W.tmrsave, 0); advance(4000);
    check('schedule: Save sends the whole timer as the web page does, then reads it back',
        sent.length === b + 2 && sent[b + 1].payload === '{"TQuery":1}' && sent[b].payload ===
        '{"TimerStart":"1 18:0","TimerStop":"1 8:30","TimerRepeat":"1 1","TimerDays":"1 Sun,Sat","TimerTemp":"1 0","TimerMode":"1 0","TimerConflict":1,"NVsave":8861}');
    check('schedule: the heater refuses the overlap with timer 2: Status "Overlaps timer 2", timer 1 stored off',
        ind.tmrstatus === 5 && W.tmrdays.value === 0);
    user(W.tmrdays, 3); user(W.tmrstart, 28); user(W.tmrsave, 1); user(W.tmrsave, 0); advance(4000);
    check('schedule: saved again without an overlap: Saved, Mon-Fri 07:00', ind.tmrstatus === 0 && W.tmrdays.value === 3 && W.tmrstart.value === 28);
    b = sent.length;
    user(W.tmrsel, 2); advance(2000);
    check('schedule: picking timer 3 reads it again (TQuery 3) and shows it: Off', sent[b].payload === '{"TQuery":3}' && ind.tmrstatus === 2 && W.tmrdays.value === 0);
    user(W.tmrstart, 4); user(W.schedopen, 0); user(W.schedopen, 1); advance(2000);
    check('schedule: closing the card drops an unsaved change', W.tmrstart.value === 0 && ind.tmrstatus === 2);
    user(W.tmrsel, 0); advance(2000);

    // Exact values for the heater tab, in the Name field of the Options switch (info() in options.js).
    const info = () => JSON.parse(W.options.settings.Name);
    check('info: timer 1 is being edited and saved; timers 1-3 and the next start as exact values',
        info().sel === 0 && info().st === 0 && JSON.stringify(info().d) === '[0,420,510,3,0,[0,1,2,3,4]]' && info().t.length === 14
        && JSON.stringify(info().t.slice(0, 3)) === '[[0,420,510,3,0,[0,1,2,3,4]],[0,1020,1320,4,21,[5,6]],[0,0,0,0,0,[]]]'
        && info().next === 'Tue 07:00' && /^\d\d:\d\d$/.test(info().clock) && info().left === 0 && info().kind === '' && info().frost === 1);
    // Quick + and -: going back to a value set a moment ago is a touch, not an echo.
    [29, 30, 29].forEach((v) => { user(W.tmrstart, v); advance(400); });
    check('quick steps: + + - on a timer ends on the last value, in the switch and in the flow', W.tmrstart.value === 29 && info().d[1] === 435 && ind.tmrstatus === 1);
    user(W.tmrstart, 28); advance(400);
    check('quick steps: back on the saved time: Saved again', info().d[1] === 420 && ind.tmrstatus === 0);
    b = sent.length;
    [4, 5, 4].forEach((v) => { user(W.frostsoak, v); advance(400); });
    advance(3000);
    check('quick steps: + + - on a frost setting: the heater ends on the last value (20 min)',
        W.frostsoak.value === 4 && /"FrostSoak":1200000/.test(sent[sent.length - 2].payload) && sent.slice(b).filter((m) => /FrostSoak/.test(m.payload)).length === 3);
    user(W.frostsoak, 3); advance(4000);

    // Everything closes 5 min after the last touch.
    advance(330000);                                                // closed at the first 15 s tick after 5 min
    check('options: everything closes 5 min after the last touch', W.options.value === 0 && W.schedopen.value === 0 && allClosed());

    // Delayed start: the heater counts down and starts itself.
    user(W.options, 1); user(W.delayopen, 1); advance(2000);
    check('delay: the stopped heater offers Start in (Off); Stop in and Time Left hidden',
        visible('delaystart') && !visible('delaystop') && W.delaystart.value === 0 && !visible('delayleft'));
    b = sent.length;
    user(W.delaystart, 1); advance(4000);
    check('info: the running delay in minutes', info().kind === 'Awake' && [14, 15].indexOf(info().left) >= 0);
    check('delay: Start in 15 min sends Awake 15 (minutes), nothing else', sent.length === b + 1 && sent[b].payload === '{"Awake":15}');
    check('delay: Time Left shown as text, the names carry it',
        visible('delayleft') && /^1[45] min$/.test(indLabels.delayleft[0]) && /Options · start in 1[45] min$/.test(W.options.settings.CustomName)
        && /Delayed Start\/Stop Details · 1[45] min$/.test(W.delayopen.settings.CustomName));
    const runsBefore = cmds(/cmd\/Run 1/).length;
    advance(905000);
    check('delay: after 15 min the heater starts itself; the flow sent no Run command',
        [2, 4, 5, 9].indexOf(ind.status) >= 0 && cmds(/cmd\/Run 1/).length === runsBefore && !visible('delayleft'));
    advance(40000);
    user(W.options, 1); user(W.delayopen, 1); advance(2000);
    check('delay: the running heater offers Stop in', visible('delaystop') && !visible('delaystart'));
    b = sent.length;
    const stopsBefore = cmds(/cmd\/Run 0/).length;
    user(W.delaystop, 1); advance(4000);
    check('delay: Stop in 15 min sends Snooze 15', sent[b].payload === '{"Snooze":15}');
    advance(905000); advance(90000);
    check('delay: after 15 min the heater stops itself and cools down; the flow sent no Run 0', ind.status === 0 && cmds(/cmd\/Run 0/).length === stopsBefore);

    // Sync Heater Clock (the simulated heater's clock runs 7 minutes slow).
    b = sent.length;
    user(W.options, 1); user(W.clocksync, 1); advance(2000);
    check('clock: Sync Heater Clock on sets the heater clock from the GX clock',
        sent.slice(b).some((m) => /^\{"DateTime":"07\/12\/2026 \d\d:\d\d:\d\d"\}$/.test(m.payload)));
    check('clock: its name shows the heater time', /Sync Heater Clock · heater \d\d:\d\d$/.test(W.clocksync.settings.CustomName));
    b = sent.length;
    user(W.clocksync, 0); user(W.clocksync, 1); advance(2000);
    check('clock: turned on again while the clocks agree: nothing sent', sent.length === b);
    user(W.options, 0); advance(2000);
}

// 8. Clean offline.
runSim({ sim: 'offline' }); drain(); advance(2000);
before = sent.length;
check('offline: state indicator shows Offline (13)', ind.status === 13);
check('offline: controls hidden', W.heater.settings.ShowUIControl === 0 && W.target.settings.ShowUIControl === 0
    && (!HAS_MODE || W.mode.settings.ShowUIControl === 0) && (!HAS_FROST || W.frost.settings.ShowUIControl === 0));
check('offline: value rows blanked (' + VALUE_ROLES.length + ' rows)', VALUE_ROLES.every((r) => ind[r] === null));
check('offline: every value row hidden (only Heater Activity left)', VALUE_ROLES.every((r) => !shown(r)));
if (OPT) { check('offline: the Options row is hidden and every options card closed', !visible('options') && allClosed()); }
if (OPT) { check('offline: the exact values for the heater tab are gone too', W.options.settings.Name === ''); }
user(W.heater, 1); if (HAS_FROST) { user(W.frost, 1); }
if (OPT) { user(W.options, 1); user(W.delaystart, 3); user(W.froston, 9); user(W.tmrsave, 1); user(W.tmrsave, 0); }
advance(8000);
check('offline: touching the switches sends nothing', sent.length === before);
runSim({ sim: 'online' }); drain(); advance(8000);
check('back online: switch follows the heater (off), no Run sent', W.heater.value === 0 && cmds(/cmd\/Run 1/).length === 3);
if (OPT) {
    check('back online: Options row back, cards closed, touched values put back (delay Off, Start Below 4 °C)',
        visible('options') && W.options.value === 0 && allClosed() && W.delaystart.value === 0 && W.froston.value === 3);
    check('back online: the timers are read again (TQuery 1-14)', sent.slice(before).filter((m) => /^\{"TQuery":\d+\}$/.test(m.payload)).length === 14);
}
check('back online: controls shown (Frost Mode only with its card open)', W.heater.settings.ShowUIControl === 2
    && (!HAS_FROST || W.frost.settings.ShowUIControl === (FROST_OPT ? 0 : 2)));
if (HAS_FROST) { check('back online: Frost Mode follows the heater (off), no frost command', W.frost.value === 0 && cmds(/"FrostEnable":1/).length === 1); }
check('back online: value rows filled again', ['body', 'supply', 'fuelrate', 'pump', 'temp2', 'fan'].every((r) => typeof ind[r] === 'number')
    && typeof room() === 'number');   // with the swap, the Cabin row only shows while running, but has its value
if (!UI_BUILT.targetShowsRoom) { check('Heat Target shows only the setpoint (no cabin measurement written)', W.target.settings.Measurement === undefined); }
check('back online (heater Stopped): Heater status card stays hidden', STOP_HIDDEN.every((r) => !shown(r)));

// 9. Silent death (no last-will): heater stops answering.
simAlive = false; before = cmds(/cmd\/Refresh/).length;
advance(100000);
check('silence: a Refresh probe was sent', cmds(/cmd\/Refresh/).length > before);
check('silence: declared Offline after no answer', ind.status === 13 && W.heater.settings.ShowUIControl === 0);

// 9b. Pi restart while the heater has another setpoint than the screen remembers (boat test, 2026-12: Heat
//     Target showed 20 °C, the heater had a lower setpoint and went into Suspended when started). The heater
//     keeps running its own setpoint (15 °C, set on the heater); Node-RED starts again with empty memory and
//     receives the heater's retained "online". Heat Target remembered 20 °C and connects at 25 s; every value
//     written to it in the first 50 s is lost (the busy start of a slow Pi), so it keeps showing 20 °C.
//     Diesel Heater remembered ON (the heater is off) and connects at 45 s, after the start-up guard, also
//     without the values written before: it reports ON, which must not start the heater.
simAlive = true;
const runCmds = cmds(/cmd\/Run/).length;
runSim({ topic: 'AfterburnerSIM/cmd/TempDesired', payload: '15' }); drain();
flow.set('ab', undefined); flow.set('abo', undefined); flow.set('absw', undefined); cUi.set('timer', null); timers = [];
before = sent.length;
W.target.value = 20; W.target.connectLate(25000, true); W.target.deaf = true;
W.heater.value = 1; W.heater.connectLate(45000, true);
W.power.emit();
runUi({ topic: 'ab-frost/state', payload: W.frost.value });   // Frost Mode reports before the heater code has started
runHeater({ topic: '_tick' }); runOpt({ topic: '_tick' });
[runHeater, runOpt].forEach((f) => f({ topic: 'AfterburnerSIM/status', payload: 'online', retain: true }));
drain(); advance(24000);
check('restart: the flow has the heater setpoint (15) before Heat Target connects', flow.get('ab').h.TempDesired === 15);
advance(2000);
check('restart: Heat Target connects showing its remembered 20 °C', W.target.value === 20);
advance(24000); W.target.deaf = false;
advance(70000);
check('restart: within two minutes Heat Target shows the heater setpoint, 15 °C', W.target.value === 15);
check('restart: Diesel Heater, connected after the guard showing ON, now shows the heater (off)', W.heater.value === 0);
check('restart: no Run command although Diesel Heater reported ON after the guard', cmds(/cmd\/Run/).length === runCmds);
check('restart: nothing sent to the heater but Refresh and reads (no setpoint, no Run)',
    sent.slice(before).every((m) => /cmd\/Refresh$/.test(m.topic) || /^\{"(TQuery|DateTime)"/.test(m.payload)));
if (HAS_FROST) {
    const fb = sent.length;
    user(W.frost, 1); advance(8000);
    check('restart: Frost Mode reported before the heater code started; a touch 2 min later is a touch (frost on sent)',
        sent.length === fb + 2 && sent[fb].payload === '{"FrostCommand":1,"FrostEnable":1}');
    user(W.frost, 0); advance(8000);
}
let w0 = W.target.writes;
advance(180000);
check('restart: once the screen agrees, Heat Target is not written again (3 min)', W.target.writes === w0);

// 9c. A write the switch misses while running: the heater's setpoint changes on the heater (18 °C) but Heat
//     Target does not take the write. The flow writes it again once a minute until the switch shows it.
W.target.deaf = true; before = sent.length;
runSim({ topic: 'AfterburnerSIM/cmd/TempDesired', payload: '18' }); drain(); advance(30000);
check('missed write: Heat Target still shows 15 while the heater has 18', W.target.value === 15);
w0 = W.target.writes;
advance(60000);
check('missed write: written again at most once a minute', W.target.writes - w0 >= 1 && W.target.writes - w0 <= 2);
W.target.deaf = false; advance(75000);
check('missed write: Heat Target shows 18 within a minute once it takes writes again, nothing sent', W.target.value === 18
    && sent.slice(before).every((m) => /cmd\/Refresh$/.test(m.topic) || /^\{"(TQuery|DateTime)"/.test(m.payload)));
user(W.target, 21); advance(8000);
check('after the restart a touch still works: Heat Target 21 sent', cmds(/cmd\/TempDesired 21/).length === 1 && W.target.value === 21);

// 9d. The heater reports a value only when it changes, so a lost message would leave the screen wrong for good
//     while the heater runs (its other values keep changing, so it is never silent). The flow reads all its values
//     once a minute.
const simHas = (name) => cSim.get('s').v[name];      // what the pretend heater really has
const lostChange = (name, v) => { drain(); runSim({ topic: 'AfterburnerSIM/cmd/' + name, payload: String(v) }); queue.length = 0; };
user(W.heater, 1); advance(60000);
lostChange('TempDesired', 15); before = sent.length;
check('lost report: the heater is running', simHas('Run') === 1 && ind.status === 5);
check('lost report: Heat Target still shows 21 while the heater has 15', W.target.value === 21 && simHas('TempDesired') === 15);
advance(76000);
check('lost report: the setpoint is read from the heater within about a minute (15), nothing set', W.target.value === 15 && commandsSince(before) === '');
before = sent.length; advance(600000);
const reads = sent.slice(before).filter((m) => /cmd\/Refresh$/.test(m.topic)).length;
check('regular read: once a minute (10 in 10 min)', reads === 10);
user(W.heater, 0); advance(300000);

// 9e. Start never sets the setpoint: the heater keeps its own, and the screen follows it.
lostChange('TempDesired', 12); before = sent.length;
user(W.heater, 1); advance(8000);
check('start: only Run 1 is sent, the heater keeps its own setpoint (12)', commandsSince(before) === 'cmd/Run 1' && simHas('TempDesired') === 12);
advance(70000);
check('start: the screen shows the heater setpoint (12) within about a minute', W.target.value === 12);
user(W.heater, 0); advance(8000);

// 10. Nothing was ever published retained or above QoS 0.
check('all commands QoS 0 and not retained', sent.every((m) => m.qos === 0 && m.retain === false));

check('rows on the hidden card (' + HIDDEN_ROWS.length + ') and the not-fitted sensor were never shown',
    HIDDEN_ROWS.length > 0 && HIDDEN_ROWS.every((r) => !everShown[r]) && !everShown.temp3);
print(fails === 0 ? '\nALL PASSED' : '\n' + fails + ' FAILED');
