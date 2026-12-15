// Screen -> Afterburner.  Input: the second output of each Virtual Switch node.
// Outputs: 0 MQTT out (commands, QoS 0, never retained), 1 '_resync' request.
// A command is sent only when a touch changed a switch away from what the flow last wrote into it
// AND the new value differs from what the heater last reported.
const S = flow.get('ab');
const now = Date.now();
const drop = (why) => { node.status({ fill: 'grey', shape: 'ring', text: 'ignored: ' + why }); return null; };
// A slider can land between two values the heater can take; put it back on the heater's value.
const snapBack = (why) => { cancel(); setTimeout(() => node.send([null, { topic: '_resync' }]), 1000); return drop(why); };
// A slider moved back to where it started: forget the value still waiting to be sent.
function cancel() { const t = context.get('timer'); if (t) { clearTimeout(t); context.set('timer', null); } }

const role = String(msg.topic).split('/')[0].replace(/^ab-/, '');
const v = Number(msg.payload);
if (!isFinite(v)) { return drop('bad value'); }
// What the switch shows now, also when the report is ignored below: "heater -> screen" writes the heater's
// value into a switch that shows something else (followHeater). 'first' = its first report since the start.
// A report that comes before the heater code has started is kept in 'absw'; the heater code takes it over.
const reports = S ? (S.sw = S.sw || {}) : (flow.get('absw') || {});
const prev = reports[role];
reports[role] = { v: v, at: now, first: prev ? prev.first : now };
if (!S) { flow.set('absw', reports); return drop('flow not started'); }
flow.set('ab', S);

// A switch reports the value it remembered from before when it connects, which on a slow Pi can be well
// after the start-up guard. If the values the flow wrote into it before then were lost, that is an old value,
// not a touch: a switch's first report in the first 3 minutes is never sent to the heater (it could start the
// heater or change its setpoint). "heater -> screen" then writes the heater's own value into it.
if (!prev && now - S.startAt < 180000) { return drop('switch connected'); }
if (now - S.startAt < 30000) { return drop('startup guard'); }
if (!S.online || !S.prefix) { return drop('heater offline'); }

const h = S.h;
if (S.shown && S.shown[role] === v) {             // the switch is only echoing the flow
    if (role === 'target' || role === 'power') { cancel(); }
    return drop('no change');
}

let out = null;
let slow = false;
const cmd = (name, value) => ({ topic: S.prefix + '/cmd/' + name, payload: String(value), qos: 0, retain: false });

if (role === 'heater') {
    if (h.Run === undefined) { return drop('heater state unknown'); }
    const run = v ? 1 : 0;
    if (run === (h.Run ? 1 : 0)) { return drop('no change'); }
    out = cmd('Run', run);
} else if (role === 'target') {
    if (h.Thermostat !== 1) { return drop('not in thermostat mode'); }
    const lo = h.TempMin === undefined ? 8 : h.TempMin;
    const hi = h.TempMax === undefined ? 35 : h.TempMax;
    const t = Math.max(lo, Math.min(hi, v));
    if (t === h.TempDesired) { cancel(); return drop('no change'); }
    out = cmd('TempDesired', t);
    slow = true;
} else if (role === 'power') {
    if (h.Thermostat !== 0) { return drop('not in fixed mode'); }
    const lo = h.MinUserPower === undefined ? 8 : h.MinUserPower;
    const hi = h.MaxUserPower === undefined ? 35 : h.MaxUserPower;
    const demand = Math.round(lo + Math.max(0, Math.min(100, v)) / 100 * (hi - lo));
    if (demand === h.TempDesired) { return snapBack('between two power steps'); }
    out = cmd('TempDesired', demand);
    slow = true;
} else if (role === 'frost') {
    // The heater's own frost protection. Sent the way the heater's web page does it: a FrostCommand wrapper.
    if (h.FrostEnable === undefined) { return drop('frost state unknown'); }
    const en = v ? 1 : 0;
    if (en === (h.FrostEnable ? 1 : 0)) { return drop('no change'); }
    const json = (o) => ({ topic: S.prefix + '/JSONin', payload: JSON.stringify(o), qos: 0, retain: false });
    out = [json({ FrostCommand: 1, FrostEnable: en }), json({ FrostCommand: 0 })];
} else if (role === 'mode') {
    if (h.Thermostat === undefined) { return drop('heater mode unknown'); }
    const thermostat = v === 0 ? 1 : 0;
    if (thermostat === h.Thermostat) { return drop('no change'); }
    // The heater uses one value (TempDesired) for both the °C setpoint and the fixed power level, so a mode
    // change alone would turn e.g. power 35 into a 35 °C setpoint. Send the value last used in the new mode.
    const o = { Thermostat: thermostat };
    const mem = S.mem || {};
    const ui = S.ui || { targetMin: 8, targetMax: 35 };
    if (thermostat === 1) {
        const lo = Math.max(ui.targetMin, h.TempMin === undefined ? 8 : h.TempMin);
        const hi = Math.min(ui.targetMax, h.TempMax === undefined ? 35 : h.TempMax);
        o.TempDesired = Math.max(lo, Math.min(hi, mem.thermo === undefined ? 20 : mem.thermo));
    } else if (mem.fixed !== undefined) {
        o.TempDesired = mem.fixed;
    }
    o.NVsave = 8861;
    out = { topic: S.prefix + '/JSONin', payload: JSON.stringify(o), qos: 0, retain: false };
} else {
    return drop('unknown control ' + role);
}

const send = () => {
    node.send([out, null]);                   // out may be a list: sent in order on the MQTT output
    const first = Array.isArray(out) ? out[0] : out;
    node.status({ fill: 'blue', shape: 'dot', text: 'sent ' + first.topic + ' = ' + first.payload });
    // If the heater did not take the command, put the screen back to what the heater reports.
    setTimeout(() => node.send([null, { topic: '_resync' }]), 5000);
};

if (slow) {                                   // sliders: only the last value within 700 ms is sent
    const old = context.get('timer');
    if (old) { clearTimeout(old); }
    context.set('timer', setTimeout(() => { context.set('timer', null); send(); }, 700));
} else {
    send();
}
return null;
