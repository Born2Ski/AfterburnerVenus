// Checks the Pi 5 build (afterburner-pi5.json): same main tab as the tested Pi 2 file, no simulator,
// and the simulator prefix is ignored even if something publishes it.
// Run from the flows folder:  jsc test/pi5_build.js
let fails = 0;
const ok = (name, c) => { print((c ? 'PASS  ' : 'FAIL  ') + name); if (!c) { fails += 1; } };
const P5 = JSON.parse(read('afterburner-pi5.json'));
const P2 = JSON.parse(read('afterburner.json'));
const tabs = (f) => f.filter((n) => n.type === 'tab').map((n) => n.label);

ok('Pi 5 file has only the Afterburner tab', JSON.stringify(tabs(P5)) === '["Afterburner"]');
ok('Pi 5 file has no simulator node', !P5.some((n) => /SIM|pretend/i.test(String(n.name)) || String(n.topic || '').indexOf('AfterburnerSIM') === 0));
ok('Pi 5 heater code ignores the simulator', P5.find((n) => n.name === 'heater → screen').func.indexOf('const ALLOW_SIM = false;') >= 0);
ok('Pi 2 heater code still allows it', P2.find((n) => n.name === 'heater → screen').func.indexOf('const ALLOW_SIM = true;') >= 0);

// Every Pi 5 node is identical to the Pi 2 node with the same id, apart from the two expected differences.
const strip = (n) => { const c = JSON.parse(JSON.stringify(n)); delete c.info; if (c.func) { c.func = c.func.replace(/const ALLOW_SIM = \w+;/, ''); } return JSON.stringify(c); };
const p2ById = {};
P2.forEach((n) => { p2ById[n.id] = n; });
ok('Pi 5 nodes match the tested Pi 2 nodes', P5.every((n) => p2ById[n.id] && strip(n) === strip(p2ById[n.id])));
ok('no command is ever retained', P5.filter((n) => n.type === 'mqtt out').every((n) => n.retain === '' || n.retain === 'false'));

// Run the Pi 5 heater code: simulator traffic must not bring it online, a real prefix must.
let clock = 1e12;
const mem = {};
const flow = { get: (k) => mem[k], set: (k, v) => { mem[k] = v; } };
const fn = new Function('msg', 'flow', 'context', 'node', 'setTimeout', 'clearTimeout', 'Date',
    P5.find((n) => n.name === 'heater → screen').func);
const run = (m) => fn(m, flow, { get() {}, set() {} }, { status() {} }, () => 0, () => {}, { now: () => clock });
run({ topic: '_tick' });
run({ topic: 'AfterburnerSIM/status', payload: 'online' });
run({ topic: 'AfterburnerSIM/sts/Run', payload: '1' });
ok('simulator messages ignored (still offline, no prefix)', mem.ab.online === false && mem.ab.prefix === null);
run({ topic: 'AfterburnerC0AB95/status', payload: 'online' });
ok('real heater prefix accepted', mem.ab.online === true && mem.ab.prefix === 'AfterburnerC0AB95');

print(fails === 0 ? '\nALL PASSED' : '\n' + fails + ' FAILED');
