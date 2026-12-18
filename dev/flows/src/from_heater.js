// Afterburner -> screen.  Inputs: MQTT messages from the heater, '_tick' (every 15 s), '_resync'.
// Outputs: one per row in ROLES (same order), then one MQTT out (Refresh only).
// The four lines marked @build are replaced by build_flows.py; the values here are defaults.
const ROLES = ["heater", "target", "power", "mode", "status", "room", "body", "supply", "fuelrate", "pump"]; // @build
const VALUES = { "TempCurrent": [["room", 1]], "TempBody": [["body", 1]], "InputVoltage": [["supply", 1]], "FuelRate": [["fuelrate", 0.001]], "PumpActual": [["pump", 1]] }; // @build
const UI = { "targetMin": 8, "targetMax": 35, "targetShowsRoom": false, "shownWhile": {}, "hiddenRows": [], "stoppedHiddenRows": [] }; // @build
const ALLOW_SIM = true; // @build  (false in the Pi 5 file: the simulator prefix is then ignored completely)

const OUT = {};
ROLES.forEach((r, i) => { OUT[r] = i; });
OUT.mqtt = ROLES.length;
const OFFLINE = 13;                // Status label index for "Offline"
const ERR_BASE = 14;               // Status label index of E-01; ErrorState 2..16 -> 14..28
const SIM = 'AfterburnerSIM';
const P = 'SwitchableOutput/output_1/';
const CONTROL_KEYS = ['Thermostat', 'Run', 'RunState', 'ErrorState', 'TempDesired',
    'TempMin', 'TempMax', 'ThermStep', 'MinUserPower', 'MaxUserPower', 'FrostEnable'];
const KNOWN = CONTROL_KEYS.concat(Object.keys(VALUES).filter((k) => CONTROL_KEYS.indexOf(k) < 0));
if (UI.targetShowsRoom && KNOWN.indexOf('TempCurrent') < 0) { KNOWN.push('TempCurrent'); }  // cabin shown in Heat Target
// Values the heater does not send but the flow works out: name -> [inputs, formula]. Used when a row shows them.
const DERIVED = { GlowPower: [['GlowCurrent', 'GlowVoltage'], (a, v) => Math.round(a * v * 10) / 10] };
Object.keys(DERIVED).forEach((d) => {
    if (VALUES[d]) { DERIVED[d][0].forEach((k) => { if (KNOWN.indexOf(k) < 0) { KNOWN.push(k); } }); }
});
const VALUE_ROWS = [];
Object.keys(VALUES).forEach((k) => VALUES[k].forEach((t) => { if (VALUE_ROWS.indexOf(t[0]) < 0) { VALUE_ROWS.push(t[0]); } }));
const now = Date.now();
let S = flow.get('ab');
if (!S) {
    S = { h: {}, shown: {}, mem: {}, online: false, prefix: null, startAt: now, lastSeen: 0, probeAt: 0, resynced: false, vis: '', ivis: {},
          sw: flow.get('absw') || {}, fix: {} };          // switch reports that came before this start
    flow.set('absw', undefined);
}
S.ui = UI;                         // screen limits, also used by "screen -> heater"
const outs = [];
for (let i = 0; i <= ROLES.length; i++) { outs.push([]); }
const has = (row) => OUT[row] !== undefined;
const put = (row, payload) => { if (has(row)) { outs[OUT[row]].push({ payload: payload }); } };
const show = (row, v) => { S.shown[row] = v; put(row, v); };   // a value written into a switch
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const refresh = () => outs[OUT.mqtt].push({ topic: S.prefix + '/cmd/Refresh', payload: '1', qos: 0, retain: false });

function pct(demand) {
    const lo = S.h.MinUserPower === undefined ? 8 : S.h.MinUserPower;
    const hi = S.h.MaxUserPower === undefined ? 35 : S.h.MaxUserPower;
    if (hi <= lo) { return 0; }
    return Math.round(clamp((demand - lo) / (hi - lo) * 100, 0, 100));
}

// Setpoint range on screen: the screen limits from layout.json, narrowed to what the heater allows.
// If the heater's setpoint is outside that (set on the heater or its app), the range stretches to
// include it, so the screen always shows the truth; it shrinks back once the setpoint is inside again.
function targetRange() {
    const hLo = S.h.TempMin === undefined ? 8 : S.h.TempMin;
    const hHi = S.h.TempMax === undefined ? 35 : S.h.TempMax;
    let lo = Math.max(UI.targetMin, hLo);
    let hi = Math.min(UI.targetMax, hHi);
    const t = S.h.TempDesired;
    if (S.h.Thermostat === 1 && t !== undefined) { lo = Math.min(lo, Math.max(t, hLo)); hi = Math.max(hi, Math.min(t, hHi)); }
    return hi > lo ? [lo, hi] : [lo, lo + 1];
}

// Remember the last setpoint (thermostat) and power level (fixed) separately: the heater keeps only one.
function remember(v) {
    const key = S.h.Thermostat === 1 ? 'thermo' : (S.h.Thermostat === 0 ? 'fixed' : null);
    if (!key || S.mem[key] === v) { return; }
    S.memPrev = Object.assign({}, S.mem);
    S.memAt = now;
    S.mem[key] = v;
}

// One Status row: the error while there is one, otherwise the run state.
function statusValue() {
    if (!S.online) { return OFFLINE; }
    const e = S.h.ErrorState;
    if (e !== undefined && e > 1) { return ERR_BASE + clamp(Math.round(e), 2, 16) - 2; }
    if (S.h.RunState === undefined) { return null; }
    return clamp(Math.round(S.h.RunState), 0, 12);
}

// Show Target in thermostat mode, Power in fixed mode, nothing while offline.
function showControls() {
    const fixed = S.h.Thermostat === 0;
    const key = !S.online ? 'off' : (fixed ? 'fixed' : 'thermo');
    if (key === S.vis) { return; }
    S.vis = key;
    const vis = (row, yes) => {
        if ((UI.optionsVis || []).indexOf(row) >= 0) { return; }   // on a card the options code opens (Frost Mode)
        const o = {}; o[P + 'Settings/ShowUIControl'] = yes ? 2 : 0; put(row, o);
    };
    vis('heater', S.online);
    vis('mode', S.online);
    vis('frost', S.online);
    vis('target', S.online && !fixed);
    vis('power', S.online && fixed);
    if (!S.online) {
        put('status', OFFLINE);
        VALUE_ROWS.forEach((r) => { put(r, { Value: null }); setRowVis(r); });   // blank and hide every value row
    }
}

function pushLimits() {
    const r = targetRange();
    const o = {};
    o[P + 'Settings/DimmingMin'] = r[0];
    o[P + 'Settings/DimmingMax'] = r[1];
    o[P + 'Settings/StepSize'] = S.h.ThermStep === 2 ? 1 : 0.5;
    put('target', o);
}

// Write one stored heater value to its row(s) on the screen.
// Rows with layout "shown_while": only shown while the heater runs (RunState 5) or only while it does not.
function rowShown(row) {
    const when = (UI.shownWhile || {})[row];
    if (!when) { return true; }
    return (S.h.RunState === 5) === (when === 'running');
}

// Value rows are shown by their own "Show" setting (gui-v2 shows an indicator with an empty value as an
// empty line, so blanking alone does not hide it). Shown only while the heater is online, its value has
// arrived (a sensor that is not fitted never shows), its shown_while rule holds and its card is not hidden.
// The build starts every value row hidden; written only when it changes.
const SHOW_IN = 'GenericInput/0/Settings/ShowUIInput';
const SOURCE_OF = {};
Object.keys(VALUES).forEach((k) => VALUES[k].forEach((t) => { SOURCE_OF[t[0]] = k; }));
function rowVisible(row) {
    if ((UI.hiddenRows || []).indexOf(row) >= 0 || !S.online) { return false; }
    if ((UI.stoppedHiddenRows || []).indexOf(row) >= 0 && S.h.RunState === 0) { return false; }   // card hidden while Stopped
    if (S.h[SOURCE_OF[row]] === undefined) { return false; }
    return rowShown(row);
}
function setRowVis(row) {
    const v = rowVisible(row) ? 2 : 0;
    if (!S.ivis) { S.ivis = {}; }
    if (S.ivis[row] === v) { return; }
    S.ivis[row] = v;
    const o = {}; o[SHOW_IN] = v; put(row, o);
}

function push(name) {
    const v = S.h[name];
    if (v === undefined || !S.online) { return; }
    (VALUES[name] || []).forEach((t) => {
        const keep = t[0] === 'room' || rowShown(t[0]);       // the Heater tab shows the cabin temperature always
        put(t[0], { Value: keep ? Math.round(v * t[1] * 1000) / 1000 : null });
        setRowVis(t[0]);
    });
    switch (name) {
        case 'Run': show('heater', v ? 1 : 0); break;
        case 'FrostEnable': show('frost', v ? 1 : 0); break;
        case 'TempDesired':
            remember(v);
            if (S.h.Thermostat === 1) { pushLimits(); show('target', v); }
            else if (S.h.Thermostat === 0) { show('power', pct(v)); }
            break;
        case 'TempCurrent':
            if (UI.targetShowsRoom) { const o = {}; o[P + 'Measurement'] = v; put('target', o); }
            break;
        case 'Thermostat':
            // TempDesired of the new mode may have arrived just before the mode itself: undo that wrong memory.
            if (S.memPrev && now - S.memAt < 3000) { S.mem = S.memPrev; }
            if (S.h.TempDesired !== undefined) { S.mem[v === 1 ? 'thermo' : 'fixed'] = S.h.TempDesired; }
            show('mode', v === 1 ? 0 : 1); showControls(); pushLimits(); push('TempDesired');
            break;
        case 'RunState': case 'ErrorState': {
            const s = statusValue();
            if (s !== null) { put('status', s); }
            if (name === 'RunState') {          // re-show or blank the rows that depend on running
                Object.keys(VALUES).forEach((k) => {
                    if (VALUES[k].some((t) => (UI.shownWhile || {})[t[0]])) { push(k); }
                });
                VALUE_ROWS.forEach(setRowVis);   // cards hidden while Stopped
            }
            break;
        }
        case 'TempMin': case 'TempMax': case 'ThermStep': pushLimits(); push('TempDesired'); break;
        case 'MinUserPower': case 'MaxUserPower': push('TempDesired'); break;
    }
}

function setValue(name, raw) {
    if (KNOWN.indexOf(name) < 0) { return; }
    const v = Number(raw);
    if (!isFinite(v) || S.h[name] === v) { return; }
    S.h[name] = v;
    push(name);
    Object.keys(DERIVED).forEach((d) => {
        const inputs = DERIVED[d][0];
        if (!VALUES[d] || inputs.indexOf(name) < 0) { return; }
        const args = inputs.map((k) => S.h[k]);
        if (args.some((a) => a === undefined)) { return; }
        const r = DERIVED[d][1].apply(null, args);
        if (S.h[d] !== r) { S.h[d] = r; push(d); }
    });
}

// The control switches must show the heater's own values (heater on/off, setpoint, power, frost). A write
// into a switch can get lost (e.g. around a Pi restart), and a switch that connects reports the value it
// remembered from before; nothing would put it right until the heater's value changes. "screen -> heater"
// keeps each switch's last report in S.sw (a switch reports every change of its value, and its remembered
// value when it connects). Checked every 15 s, once the switch has been left alone for 10 s: a switch that
// shows another value gets the heater's value again (retried once a minute); a switch that has not reported
// yet gets it once; and once more after a switch's first report, so it is written after the switch appeared.
const CONTROLS = ['heater', 'target', 'power', 'mode', 'frost'];
function heaterValue(row) {
    const h = S.h;
    switch (row) {
        case 'heater': return h.Run === undefined ? undefined : (h.Run ? 1 : 0);
        case 'frost': return h.FrostEnable === undefined ? undefined : (h.FrostEnable ? 1 : 0);
        case 'mode': return h.Thermostat === undefined ? undefined : (h.Thermostat === 1 ? 0 : 1);
        case 'target': return h.Thermostat === 1 ? h.TempDesired : undefined;
        case 'power': return h.Thermostat === 0 && h.TempDesired !== undefined ? pct(h.TempDesired) : undefined;
    }
    return undefined;
}
function followHeater() {
    if (!S.sw) { S.sw = {}; }
    if (!S.fix) { S.fix = {}; }
    CONTROLS.forEach((row) => {
        const want = heaterValue(row);
        if (!has(row) || want === undefined) { return; }
        const sw = S.sw[row];
        const wrote = S.fix[row] || 0;
        if (sw && now - sw.at < 10000) { return; }                 // touched or changed just now
        const done = !sw ? wrote > 0 : (sw.v === want ? wrote >= (sw.first || 0) : now - wrote < 60000);
        if (done) { return; }
        S.fix[row] = now;
        if (row === 'target') { pushLimits(); }
        show(row, want);
    });
}

function resync() {
    S.vis = '';
    showControls();
    if (S.online) { pushLimits(); }
    KNOWN.forEach(push);
}

function goOnline() {
    if (S.online) { return; }
    S.online = true;
    refresh();
    resync();          // also undoes anything touched on the screen while the heater was away
}

function goOffline() {
    S.online = false;
    S.probeAt = 0;
    S.h = {};          // forget everything; the heater must report its state again before any command
    S.shown = {};
    S.vis = '';
    showControls();
}

if (msg.topic === '_tick') {
    if (!S.resynced && now - S.startAt > 20000) { S.resynced = true; resync(); }
    // Once a minute, write every value row's value and "Show" setting again: an indicator node that was
    // restarted on its own (e.g. by an update that changed only that row) comes back empty and hidden.
    S.ticks = (S.ticks || 0) + 1;
    if (S.online && S.ticks % 4 === 0) { S.ivis = {}; Object.keys(VALUES).forEach(push); }
    if (S.online) {
        if (S.probeAt && now - S.probeAt > 10000) { goOffline(); }
        else if (!S.probeAt && now - S.lastSeen > 60000) { S.probeAt = now; refresh(); }
        // Once a minute, read all the heater's values: it reports a value only when it changes, so a lost
        // message would leave the screen on an old setpoint for as long as the heater runs.
        else if (!S.probeAt && S.ticks % 4 === 0) { refresh(); }
    }
    if (S.online) { followHeater(); } else { showControls(); }
} else if (msg.topic === '_resync') {
    resync();
} else {
    const parts = String(msg.topic).split('/');
    const prefix = parts[0];
    if (parts.length < 2 || prefix === 'N' || prefix === 'homeassistant') { return null; }
    if (!ALLOW_SIM && prefix === SIM) { return null; }
    if (!S.prefix) { S.prefix = prefix; }
    if (S.prefix === SIM && prefix !== SIM) {       // a real heater always wins over the simulator
        S.prefix = prefix; S.h = {}; S.shown = {}; S.online = false; S.vis = '';
    }
    if (prefix !== S.prefix) { return null; }
    const live = msg.retain !== true;
    if (parts[1] === 'status') {
        S.lastSeen = now; S.probeAt = 0;
        if (String(msg.payload) === 'online') { goOnline(); } else if (S.online) { goOffline(); }
    } else {
        if (live) { S.lastSeen = now; S.probeAt = 0; goOnline(); }   // live traffic proves it is there
        if (parts[1] === 'sts' && parts.length === 3) {
            setValue(parts[2], msg.payload);
        } else if (parts[1] === 'JSONout') {
            let o = msg.payload;
            if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = null; } }
            if (o && typeof o === 'object') {
                // limits and mode first, so TempDesired lands on the right slider within the right range
                ['TempMin', 'TempMax', 'ThermStep', 'Thermostat'].forEach((k) => { if (o[k] !== undefined) { setValue(k, o[k]); } });
                Object.keys(o).forEach((k) => setValue(k, o[k]));
            }
        }
    }
}

flow.set('ab', S);
node.status({
    fill: S.online ? 'green' : 'red', shape: 'dot',
    text: (S.prefix || 'no heater seen') + (S.online ? ' online' : ' offline')
});
return outs.map((a) => (a.length ? a : null));
