// A pretend Afterburner. Publishes and reacts like the documents say the real one does.
// Inputs: MQTT commands (AfterburnerSIM/cmd/<Name>, AfterburnerSIM/JSONin), msg.sim buttons, msg.sim='tick' every 2 s.
const PFX = 'AfterburnerSIM';
const RUNSTR = ['Stopped', 'Ready', 'Igniting', 'Ignition retry pause', 'Ignited', 'Running', 'Stopping',
    'Shutting down', 'Cooling', 'Heating glow plug', 'Suspended', 'Suspending', 'Suspend cooling'];
const ERRSTR = ['', '', 'E-01: Low voltage', 'E-02: High voltage', 'E-03: Glow plug fault', 'E-04: Pump fault',
    'E-05: Overheat', 'E-06: Motor fault', 'E-07: No heater comms', 'E-08: Flame out', 'E-09: Temp sense',
    'E-10: Ignition fail', 'E-11: Failed 1st ignite', 'E-12: Excess fuel shutdown', 'E-13: Low voltage cutout',
    'E-14: Body sensor failure', 'E-15: Crazy pump'];
let s = context.get('s');
if (!s) {
    s = {
        online: false, ticks: 0, volt: 12.6, sent: {},
        v: { Run: 0, RunState: 0, ErrorState: 0, TempDesired: 20, Thermostat: 1, TempCurrent: 16, TempBody: 15,
             InputVoltage: 12.6, FuelRate: 0, PumpActual: 0, PumpFixed: 0, FanRPM: 0, FanVoltage: 0,
             GlowVoltage: 0, GlowCurrent: 0, Temp2Current: 3.5, Altitude: 120,
             Temp4Current: 18.5, Humidity: 45, Pressure: 1013, FrostEnable: 0,
             GPin1: 0, GPin2: 0, GPout1: 0, GPout2: 0, GPanlg: 0 }
    };
}
if (!s.x) {
    // Settings and timers reported only in JSONout (values as read from the real heater on 2026-12-05).
    s.x = { FrostOn: 4, FrostRise: 4, FrostMaxHz: 29, FrostSoak: 900000, FrostStart: 0, FrostStop: 0 };
    s.awake = 0; s.snooze = 0;                     // delayed start / stop, seconds left
    s.clockOff = -420000;                          // the heater's clock runs 7 minutes slow
    s.pend = {};                                   // a timer being saved, until its TimerConflict arrives
    const tmr = (start, stop, days, repeat, temp) => ({ start: start, stop: stop, days: days, repeat: repeat, temp: temp, mode: 0 });
    s.tm = [tmr('07:00', '08:30', 'Mon,Tue,Wed,Thu,Fri', 1, 0), tmr('17:00', '22:00', 'Sat,Sun', 1, 21)];
    while (s.tm.length < 14) { s.tm.push(tmr('00:00', '00:00', 'None', 0, 0)); }
}
const v = s.v;
const out = [];
const pub = (t, p, retain) => out.push({ topic: PFX + '/' + t, payload: String(p), qos: 0, retain: !!retain });
const pubJSON = (o) => out.push({ topic: PFX + '/JSONout', payload: JSON.stringify(o), qos: 0, retain: false });
const pad2 = (n) => ('0' + n).slice(-2);
function clockText() {                             // "D/M/YYYY HH:MM:SS", as the heater writes it
    const t = new Date(Date.now() + s.clockOff);
    return t.getDate() + '/' + (t.getMonth() + 1) + '/' + t.getFullYear() + ' ' + pad2(t.getHours()) + ':' + pad2(t.getMinutes()) + ':' + pad2(t.getSeconds());
}
function hm(text) {                                // "7:0" or "07:00" -> "07:00"
    const m = String(text).match(/(\d{1,2}):(\d{1,2})/);
    return m ? pad2(Number(m[1]) % 24) + ':' + pad2(Number(m[2]) % 60) : '00:00';
}
function timerJSON(n) {
    const t = s.tm[n - 1];
    return { TimerStart: n + ' ' + t.start, TimerStop: n + ' ' + t.stop, TimerDays: n + ' ' + t.days,
             TimerRepeat: n + ' ' + t.repeat, TimerTemp: n + ' ' + t.temp, TimerMode: n + ' ' + t.mode };
}
// Week minutes a timer covers, for the overlap check ("Next" checked against every day here).
function spans(t) {
    if (t.days === 'None') { return []; }
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const days = t.days === 'Next' ? [0, 1, 2, 3, 4, 5, 6] : t.days.split(',').map((d) => names.indexOf(d)).filter((d) => d >= 0);
    const mins = (x) => { const p = x.split(':'); return Number(p[0]) * 60 + Number(p[1]); };
    let a = mins(t.start), b = mins(t.stop);
    if ((t.mode & 3) === 1) { a = b; b = a + 1; } else if ((t.mode & 3) === 2) { b = a + 1; } else if (b <= a) { b += 1440; }
    return days.map((d) => [d * 1440 + a, d * 1440 + b]);
}
const overlaps = (x, y) => x.some((p) => y.some((q) => [-10080, 0, 10080].some((sh) => p[0] < q[1] + sh && q[0] + sh < p[1])));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const r1 = (x) => Math.round(x * 10) / 10;
const fixedHz = () => r1(1.4 + (clamp(v.TempDesired, 8, 35) - 8) / 27 * 3.6);
const burning = () => [2, 3, 4, 5, 9].indexOf(v.RunState) >= 0;

function publish(all) {
    v.RunString = RUNSTR[v.RunState];
    v.ErrorString = ERRSTR[v.ErrorState] || '';
    Object.keys(v).forEach((k) => {
        if (all || s.sent[k] !== v[k]) { s.sent[k] = v[k]; pub('sts/' + k, v[k], true); }
    });
    if (all) {
        const full = Object.assign({}, v, { TempMin: 8, TempMax: 35, ThermStep: 1, MinUserPower: 8, MaxUserPower: 35 },
            s.x, { Awake: s.awake, Snooze: s.snooze, DateTime: clockText() });
        pub('JSONout', JSON.stringify(full), false);
    }
}

function stop() {
    v.Run = 0;
    if (burning()) { v.RunState = 6; s.ticks = 0; }
}

function command(name, val) {
    const n = Number(val);
    if (name === 'Run') {
        const on = n === 1 || val === 'on' || val === 'heat';
        if (on) {
            if ([6, 7, 8].indexOf(v.RunState) >= 0) { return; }      // cannot restart until cooled
            v.ErrorState = 0;                                          // a new start request clears the error
            if (!burning()) { v.Run = 1; v.RunState = 9; s.ticks = 0; }
        } else { stop(); }
    } else if (name === 'TempDesired' && isFinite(n)) {
        v.TempDesired = v.Thermostat === 1 ? clamp(Math.round(n * 2) / 2, 8, 35) : clamp(Math.round(n), 8, 35);
    } else if (name === 'Thermostat' && (n === 0 || n === 1)) {
        v.Thermostat = n;
        v.TempDesired = clamp(Math.round(v.TempDesired), 8, 35);
    } else if (name === 'FrostEnable' && (n === 0 || n === 1)) {
        v.FrostEnable = n;                    // (no frost starts simulated; FrostCommand wrapper is accepted and ignored)
    } else if (name === 'Refresh') {
        publish(true);
    } else if (s.x[name] !== undefined) {                       // frost settings (sent inside the FrostCommand wrapper)
        s.x[name] = (name === 'FrostStart' || name === 'FrostStop') ? hm(val) : n;
        const o = {}; o[name] = s.x[name]; pubJSON(o);
    } else if (name === 'Awake' || name === 'Snooze') {         // minutes in, seconds out (as the web page shows it)
        const key = name === 'Awake' ? 'awake' : 'snooze';
        s[key] = isFinite(n) && n > 0 ? Math.round(n * 60) : 0;
        const o = {}; o[name] = s[key]; pubJSON(o);
    } else if (name === 'TQuery' && n >= 1 && n <= 14) {
        pubJSON(timerJSON(n));
    } else if (/^Timer(Start|Stop|Days|Repeat|Temp|Mode)$/.test(name)) {
        const m = String(val).match(/^(\d+)\s+(.*)$/);
        if (m) {
            const p = s.pend[m[1]] || (s.pend[m[1]] = {});
            const f = name.slice(5).toLowerCase();
            p[f] = (f === 'start' || f === 'stop') ? hm(m[2]) : (f === 'days' ? m[2].trim() : Number(m[2]));
        }
    } else if (name === 'TimerConflict' && n >= 1 && n <= 14 && s.pend[n]) {   // the end of a timer save
        const t = Object.assign({}, s.tm[n - 1], s.pend[n]);
        delete s.pend[n];
        const other = s.tm.findIndex((x, i) => i !== n - 1 && overlaps(spans(x), spans(t)));
        if (other >= 0) { t.days = 'None'; pubJSON({ TimerConflict: other + 1 }); }   // refused: stored switched off
        s.tm[n - 1] = t;
    } else if (name === 'DateTime') {
        const m = String(val).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2}):?(\d{1,2})?/);
        if (m) {
            s.clockOff = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6] || 0)).getTime() - Date.now();
            pubJSON({ DateTime: clockText() });
        }
    }
}

// Delayed start / stop: the heater counts down itself and then starts or stops (2 s per tick).
function countdown() {
    if (s.awake > 0) {
        if (v.Run === 1 || burning()) { s.awake = 0; }             // started otherwise: the delay ends
        else { s.awake = Math.max(0, s.awake - 2); if (s.awake === 0) { command('Run', 1); } }
        pubJSON({ Awake: s.awake });
    }
    if (s.snooze > 0) {
        if (v.Run === 0) { s.snooze = 0; }                          // stopped otherwise
        else { s.snooze = Math.max(0, s.snooze - 2); if (s.snooze === 0) { stop(); } }
        pubJSON({ Snooze: s.snooze });
    }
}

function tick() {
    s.ticks += 1;
    const next = (after, state) => { if (s.ticks >= after) { v.RunState = state; s.ticks = 0; } };
    if (v.RunState === 9) { next(3, 2); }
    else if (v.RunState === 2) { next(3, 4); }
    else if (v.RunState === 4) { next(2, 5); }
    else if (v.RunState === 6) { next(1, 7); }
    else if (v.RunState === 7) { next(3, 8); }
    else if (v.RunState === 8 && v.TempBody < 55) { v.RunState = 0; s.ticks = 0; }

    let hz = 0;
    if (v.RunState === 2) { hz = 1.4; }
    if (v.RunState === 4 || v.RunState === 5) {
        hz = v.Thermostat === 0 ? fixedHz() : r1(clamp(1.4 + (v.TempDesired - v.TempCurrent) * 1.2, 1.4, 5.0));
    }
    v.PumpActual = hz;
    v.PumpFixed = v.Thermostat === 0 ? fixedHz() : 0;
    v.FuelRate = Math.round(hz * 79);
    v.FanRPM = hz > 0 ? Math.round(1500 + hz * 600) : ([6, 7, 8].indexOf(v.RunState) >= 0 ? 2500 : 0);
    v.TempBody = Math.round(v.TempBody + (hz > 0 ? (180 - v.TempBody) * 0.08 : (15 - v.TempBody) * 0.15));
    v.TempCurrent = r1(v.TempCurrent + (hz > 0 ? 0.02 * hz : (16 - v.TempCurrent) * 0.01));
    v.InputVoltage = s.volt;
    const glowing = v.RunState === 9 || v.RunState === 2 || v.RunState === 7;
    v.GlowVoltage = glowing ? r1(s.volt - 1.1) : 0;
    v.GlowCurrent = glowing ? 8.6 : 0;
    v.FanVoltage = v.FanRPM ? r1(v.FanRPM / 450) : 0;
    v.GPout1 = burning() ? 1 : 0;                  // e.g. an output that follows "heater running"
    v.Temp2Current = r1(3.5 + Math.sin(Date.now() / 600000));
}

if (msg.sim === 'online') {
    s.online = true;
    pub('status', 'online', true);
    publish(true);
} else if (msg.sim === 'offline') {
    s.online = false;
    pub('status', 'offline', true);
} else if (s.online) {
    if (msg.sim === 'tick') { tick(); countdown(); }
    else if (msg.sim === 'fault') { v.ErrorState = 9; stop(); }
    else if (msg.sim === 'lowvolt') { s.volt = 10.9; v.InputVoltage = 10.9; }
    else if (msg.sim === 'normalvolt') { s.volt = 12.6; v.InputVoltage = 12.6; }
    else if (msg.sim === 'delayend') {             // test button: a running delay jumps to its last minute
        if (s.awake > 60) { s.awake = 60; pubJSON({ Awake: 60 }); }
        if (s.snooze > 60) { s.snooze = 60; pubJSON({ Snooze: 60 }); }
    }
    else if (msg.topic) {
        const parts = String(msg.topic).split('/');
        if (parts[1] === 'cmd' && parts.length === 3) { command(parts[2], msg.payload); }
        else if (parts[1] === 'JSONin') {
            let o = msg.payload;
            if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = null; } }
            if (o && typeof o === 'object') { Object.keys(o).forEach((k) => command(k, o[k])); }
        }
    }
    publish(false);
}

context.set('s', s);
node.status({
    fill: s.online ? 'green' : 'red', shape: 'dot',
    text: s.online ? (RUNSTR[v.RunState] + (v.ErrorState > 1 ? ' / ' + ERRSTR[v.ErrorState] : '')) : 'powered off'
});
return [out];
