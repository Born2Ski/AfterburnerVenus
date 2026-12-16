// A small stand-in for the GX: runs the built flow (flows/afterburner.json, with the pretend heater) and offers its
// virtual switches and indicators as D-Bus values. Started by run.py.
//   out: {"set":[[uid, value], ...]} | {"mqtt":"topic payload"}     in: {"write":[uid, value]} | {"sim":"fault"} | {"json":{...}}
// LAG = delay in ms of every value in both directions. TICK = ms between the pretend heater's steps (2 s on a GX).
'use strict';
const fs = require('fs');
const LAG = Number(process.env.LAG || 80), TICK = Number(process.env.TICK || 2000);
const FLOW = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const later = (fn) => setTimeout(fn, LAG);

const flowCtx = {}, ctxOf = (m) => ({ get: (k) => m[k], set: (k, v) => { m[k] = v; } });
const byId = {}; FLOW.forEach((n) => { byId[n.id] = n; });
const flows = {}; FLOW.forEach((n) => { if (n.z && !flows[n.z]) { flows[n.z] = ctxOf({}); } });
const fns = {}, dev = {};
const SW = 'SwitchableOutput/output_1/', GI = 'GenericInput/0/';
const uidOf = (n) => 'dbus/com.victronenergy.switch.' + (n.type === 'victron-virtual-switch' ? 'virtual_' : 'vindic_') + n.id;

FLOW.forEach((n) => {
    if (n.type === 'function') { fns[n.id] = { run: new Function('msg', 'flow', 'context', 'node', n.func), ctx: ctxOf({}) }; }
    if (n.type === 'victron-virtual-switch') {
        const t = n.switch_1_type, main = SW + (t === 0 || t === 1 ? 'State' : 'Dimming');
        const v = { Serial: n.id, CustomName: n.name };
        v[SW + 'State'] = 0;
        if (main !== SW + 'State') { v[main] = Number(n.switch_1_initial) || 0; }
        v[SW + 'Name'] = 'Switch'; v[SW + 'Settings/CustomName'] = n.switch_1_customname; v[SW + 'Settings/ShowUIControl'] = n.switch_1_show_ui_input;
        if (t === 6) { v[SW + 'Settings/Labels'] = JSON.parse(n.switch_1_label); }
        if (t === 3) { v[SW + 'Settings/DimmingMin'] = n.switch_1_min; v[SW + 'Settings/DimmingMax'] = n.switch_1_max; v[SW + 'Settings/StepSize'] = n.switch_1_step; }
        dev[n.id] = { n: n, v: v, main: main, topic: n.name + '/' + { 0: 'state', 1: 'state', 3: 'temperature', 6: 'selected', 7: 'value' }[t] };
    }
    if (n.type === 'victron-virtual-indicator') {
        const v = { Serial: n.id, CustomName: n.name };
        v[GI + 'Value'] = null; v[GI + 'Settings/ShowUIInput'] = n.show_ui_input;
        if (n.indicator_type === 0) { v[GI + 'Settings/Labels'] = n.labels.split(','); }
        dev[n.id] = { n: n, v: v };
    }
});

const show = (d, k) => later(() => out({ set: [[uidOf(d.n) + '/' + k, d.v[k]]] }));
function setValue(d, k, value) {                                        // a change on D-Bus, from either side
    if (JSON.stringify(d.v[k]) === JSON.stringify(value)) { show(d, k); return; }
    if (!(k in d.v)) { throw new Error('no such path: ' + d.n.name + ' ' + k); }
    d.v[k] = value;
    show(d, k);
    if (k === d.main) { setImmediate(() => route(d.n, 1, { topic: d.topic, payload: value })); }
}
function route(n, port, msg) { (n.wires[port] || []).forEach((id) => input(byId[id], Object.assign({}, msg))); }
function input(n, msg) {
    if (n.type === 'function') {
        const node = { status: () => {}, send: (a) => send(n, a), warn: () => {} };
        send(n, fns[n.id].run(msg, flows[n.z], fns[n.id].ctx, node));
    } else if (n.type === 'mqtt out') { publish(msg); }
    else if (dev[n.id]) {
        const d = dev[n.id], p = msg.payload;
        if (p !== null && typeof p === 'object') { Object.keys(p).forEach((k) => setValue(d, k === 'Value' ? GI + k : k, p[k])); }
        else { setValue(d, d.main || GI + 'Value', p); }
    }
}
function send(n, r) { (r || []).forEach((port, i) => [].concat(port || []).forEach((m) => { if (m) { route(n, i, m); } })); }
const match = (f, t) => new RegExp('^' + f.replace(/\+/g, '[^/]+').replace('#', '.*') + '$').test(t);
function publish(m) {
    if (/\/(cmd\/|JSONin)/.test(m.topic) && !/TQuery|Refresh/.test(m.topic + m.payload)) { out({ mqtt: m.topic.replace(/^[^/]+\//, '') + ' ' + m.payload }); }
    setTimeout(() => FLOW.filter((n) => n.type === 'mqtt in' && match(n.topic, m.topic)).forEach((n) => route(n, 0, { topic: m.topic, payload: String(m.payload) })), 20);
}

const inject = (n) => { const m = {}; n.props.forEach((p) => { m[p.p] = p.v; }); route(n, 0, m); };
const named = (s) => FLOW.find((n) => n.type === 'inject' && n.name === s);
const simFn = FLOW.find((n) => n.name === 'pretend Afterburner');
out({ set: [].concat(...Object.values(dev).map((d) => Object.keys(d.v).map((k) => [uidOf(d.n) + '/' + k, d.v[k]]))) });
inject(named('every 15 s'));
const S = flows[named('every 15 s').z];
S.get('ab').startAt -= 200000;                                          // skip the start-up guard
Object.values(dev).forEach((d) => { if (d.main) { route(d.n, 1, { topic: d.topic, payload: d.v[d.main] }); } });   // first reports
setInterval(() => inject(named('every 15 s')), 15000);
setInterval(() => input(simFn, { sim: 'tick' }), TICK);
if (!process.env.OFFLINE) { setTimeout(() => input(simFn, { sim: 'online' }), 300); }

let buf = '';
process.stdin.on('data', (b) => {
    buf += b;
    const lines = buf.split('\n'); buf = lines.pop();
    lines.filter((x) => x).forEach((x) => {
        const o = JSON.parse(x);
        if (o.sim) { input(simFn, { sim: o.sim }); }
        if (o.json) { input(simFn, { topic: 'AfterburnerSIM/JSONin', payload: JSON.stringify(o.json) }); }
        if (o.write) {
            later(() => {
                const d = Object.values(dev).find((y) => o.write[0].indexOf(uidOf(y.n) + '/') === 0);
                setValue(d, o.write[0].slice(uidOf(d.n).length + 1), o.write[1]);
            });
        }
    });
});
process.stdin.on('end', () => process.exit(0));
