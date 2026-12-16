// Options cards (plan §4.3): Options, Frost Mode, Schedule, Delayed Start/Stop, and Sync Heater Clock.
// Inputs: the heater's MQTT messages (+/status, +/sts/#, +/JSONout), '_tick' every 15 s, and the second
// output of every options switch (topic ab-<role>/<state|selected>).
// Outputs: one per row in ROLES (same order), then one MQTT out (JSONin only, QoS 0, never retained).
// Safety (plan §5): openers and Sync Heater Clock never start or stop the heater. Frost settings, a delay
// and a timer are sent only after a touch, never during the start-up guard or while the heater is offline.
// On its own the flow sends only TQuery (reading the timers) and, while Sync Heater Clock is on, DateTime.
// The two lines marked @build are replaced by build_flows.py (rows, labels and texts in the flow's language).
const ROLES = []; // @build
const CONF = { cards: [], rows: {}, parent: {}, delayMin: [], text: {}, liveNames: false, liveLabels: false }; // @build

const OUT = {};
ROLES.forEach((r, i) => { OUT[r] = i; });
const MQ = ROLES.length;
const P = 'SwitchableOutput/output_1/';
const GI = 'GenericInput/0/';
const GUARD = 30000;               // same start-up guard as "screen -> heater"
const AUTO_CLOSE = 300000;         // everything closes 5 min after the last touch
const ECHO_MS = 5000;              // a switch reports a value the flow wrote back within this time, once
const DAY = 86400000;
const T = CONF.text || {};
const now = Date.now();
const S = flow.get('ab');          // the heater code's state: prefix, online, start time, run state
let O = flow.get('abo');
if (!O) {
    O = { open: {}, h: {}, tm: [], sel: 0, draft: null, reload: true, conflict: 0, dl: null, picked: null,
          dtOff: null, clock: false, clockDue: true, clockAt: 0, lastTouch: 0, online: false, ticks: 0, w: {} };
}
const outs = [];
for (let i = 0; i <= ROLES.length; i++) { outs.push([]); }
const has = (role) => OUT[role] !== undefined;
const put = (role, payload) => { if (has(role)) { outs[OUT[role]].push({ payload: payload }); } };
const json = (o) => ({ topic: S.prefix + '/JSONin', payload: JSON.stringify(o), qos: 0, retain: false });
const send = (o) => outs[MQ].push(json(o));
const fmt = (s, v) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : v[k]));
const pad2 = (n) => ('0' + n).slice(-2);
const hhmm = (m) => pad2(Math.floor(m / 60) % 24) + ':' + pad2(m % 60);
const online = () => !!(S && S.online && S.prefix);
const guarded = () => !S || now - S.startAt < GUARD;
const isOpener = (role) => CONF.parent[role] !== undefined;
const cardOf = {};
(CONF.cards || []).forEach((c) => c.rows.forEach((r) => { cardOf[r] = c; }));

// ---- writing into the switches and indicators (only what changed) --------------------------------
function write(role, key, value) {
    if (!has(role)) { return; }
    const w = O.w[role] || (O.w[role] = {});
    const k = JSON.stringify(value);
    if (w[key] === k) { return; }
    w[key] = k;
    const sw = CONF.rows[role].node === 'switch';
    const o = {};
    if (key === 'v') {
        // Remember what was written for a few seconds: the switch reports each value back, and the report of a
        // value already replaced (e.g. a heater setting that arrives in two messages) must not count as a touch.
        // Each report uses up its entry, and a touch clears them (touch()), so going back to a value set a moment
        // ago (quick + and - on the heater tab) counts as a touch.
        w.hist = (w.hist || []).filter((x) => now - x.at < ECHO_MS).concat([{ v: k, at: now }]);
        put(role, sw ? value : { Value: value });
        return;
    }
    if (key === 'show') { o[sw ? P + 'Settings/ShowUIControl' : GI + 'Settings/ShowUIInput'] = value ? 2 : 0; }
    if (key === 'info') { o[P + 'Name'] = value; }                               // see info()
    if (key === 'name') { o[(sw ? P : GI) + 'Settings/CustomName'] = value; }
    if (key === 'labels') { o[(sw ? P : GI) + 'Settings/Labels'] = value; }
    put(role, o);
}
const snap = (role) => { if (O.w[role]) { delete O.w[role].v; } };    // a touch not taken: put the flow's value back

// A heater value in a dropdown: its entry, or (live labels) an extra entry with the exact value, so the
// screen shows the truth (e.g. 07:10 set on the heater itself).
function choose(role, idx, extra) {
    const base = CONF.rows[role].labels;
    const w = O.w[role] || {};
    if (idx !== null && idx >= 0 && idx < base.length) {
        if (CONF.liveLabels && w.labels !== undefined && w.labels !== JSON.stringify(base)) { write(role, 'labels', base); }
        write(role, 'v', idx);
    } else if (CONF.liveLabels && extra) {
        write(role, 'labels', base.concat([extra]));
        write(role, 'v', base.length);
    } else {
        write(role, 'v', Math.max(0, Math.min(base.length - 1, idx === null ? 0 : idx)));
    }
}

// ---- the heater's values -----------------------------------------------------------------------------
const TKEYS = { TimerStart: 'start', TimerStop: 'stop', TimerDays: 'days', TimerRepeat: 'repeat', TimerTemp: 'temp', TimerMode: 'mode' };
const WEB_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];          // as the heater writes them; 0 = Monday
// "HH:MM" (the dictionary's format). A plain number is read as minutes after midnight (format unconfirmed, T7).
function minutes(v) {
    if (typeof v === 'number') { return isFinite(v) ? Math.round(v) % 1440 : undefined; }
    const m = String(v).match(/^\s*(\d{1,2}):(\d{1,2})/);
    if (m) { return (Number(m[1]) * 60 + Number(m[2])) % 1440; }
    return isFinite(Number(v)) && String(v).trim() !== '' ? Math.round(Number(v)) % 1440 : undefined;
}
function parseDays(v) {
    const s = String(v).trim();
    if (/^next$/i.test(s)) { return { next: true, set: [] }; }
    const set = [];
    s.split(/[ ,]+/).forEach((d) => { const i = WEB_DAYS.indexOf(d.slice(0, 3)); if (i >= 0 && set.indexOf(i) < 0) { set.push(i); } });
    return { next: false, set: set.sort() };
}
function timerValue(key, raw) {
    const m = String(raw).trim().match(/^(\d+)\s*(.*)$/);
    if (!m) { return; }
    const n = Number(m[1]);
    if (n < 1 || n > 14) { return; }
    const t = O.tm[n - 1] || (O.tm[n - 1] = {});
    const f = TKEYS[key];
    if (f === 'start' || f === 'stop') { t[f] = minutes(m[2]); }
    else if (f === 'days') { t.days = parseDays(m[2]); }
    else { t[f] = Number(m[2]); }
    if (known(t) && n - 1 === O.sel && (O.reload || !O.draft)) { O.draft = draftOf(t); O.reload = false; }
}
const known = (t) => !!t && ['start', 'stop', 'days', 'repeat', 'temp', 'mode'].every((k) => t[k] !== undefined && t[k] === t[k]);
function parseDateTime(s) {                                                    // "D/M/YYYY HH:MM:SS"
    const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
    if (!m) { return null; }
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6] || 0)).getTime();
}
function store(k, v) {
    if (TKEYS[k]) { timerValue(k, v); return; }
    if (k === 'TimerConflict') { const n = parseInt(String(v).trim().split(/\s+/).pop(), 10); O.conflict = n >= 1 && n <= 14 ? n : 0; return; }
    if (k === 'DateTime') { const t = parseDateTime(v); if (t !== null) { O.dtOff = t - now; } return; }
    if (k === 'Awake' || k === 'Snooze') {
        const sec = Number(v);                         // reported in seconds (web page); sent in minutes (T1)
        if (sec > 0) { O.dl = { kind: k, sec: sec, at: now }; }
        else if (O.dl && O.dl.kind === k) { O.dl = null; O.picked = null; }
        return;
    }
    O.h[k] = v;
}
const hnum = (k) => (O.h[k] === undefined ? (S && S.h ? S.h[k] : undefined) : Number(O.h[k]));

// ---- what is shown ------------------------------------------------------------------------------------
const runState = () => (S && S.h ? S.h.RunState : undefined);
function delayLeft() {                                                         // seconds, counted on between reports
    if (!O.dl) { return 0; }
    return Math.max(0, O.dl.sec - (now - O.dl.at) / 1000);
}
function delayKind() {
    if (delayLeft() > 0) { return O.dl.kind; }
    const rs = runState();
    return rs === undefined ? null : (rs === 0 ? 'Awake' : 'Snooze');
}
function hmText(min) {
    if (min < 60) { return min + ' ' + T.min; }
    return Math.floor(min / 60) + ' ' + T.h + (min % 60 ? ' ' + (min % 60) + ' ' + T.min : '');
}
function frostWindow() {
    const a = minutes(O.h.FrostStart), b = minutes(O.h.FrostStop);
    if (a === undefined || b === undefined || a === b) { return null; }        // the same = always allowed
    return { from: a, until: b };
}
const heaterNow = () => now + (O.dtOff === null ? 0 : O.dtOff);
function draftOf(t) {
    return { action: t.mode & 3, gpio: t.mode & 12, start: t.start, stop: t.stop, next: !!t.days.next,
             set: t.days.set.slice(), repeat: t.repeat ? 1 : 0, temp: t.temp };
}
const DAYSETS = [[], null, [0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4], [5, 6]];
function daysIdx(d) {
    if (d.next) { return 1; }
    if (!d.set.length) { return 0; }
    for (let i = 2; i <= 4; i++) { if (DAYSETS[i].join() === d.set.join() && d.repeat === 1) { return i; } }
    return 5;                                                                  // another combination, set on the heater
}
const dayList = (set) => set.map((i) => (T.days || WEB_DAYS)[i]).join(', ');
function summary(i) {
    const t = O.tm[i];
    if (!known(t)) { return CONF.rows.tmrsel.labels[i]; }
    const d = draftOf(t), di = daysIdx(d);
    if (di === 0) { return (i + 1) + ' · ' + T.timer_off; }
    const when = d.action === 1 ? fmt(T.timer_stop, { t: hhmm(d.stop) }) : d.action === 2 ? fmt(T.timer_start, { t: hhmm(d.start) })
        : hhmm(d.start) + '–' + hhmm(d.stop);
    return (i + 1) + ' · ' + when + ' ' + (di === 5 ? dayList(d.set) : CONF.rows.tmrdays.labels[di]);
}
function statusIdx() {                                     // Saved, Not saved, Off, Reading, Overlaps timer 1..14
    if (O.conflict) { return 3 + O.conflict; }
    const t = O.tm[O.sel];
    if (!known(t) || !O.draft) { return 3; }
    if (JSON.stringify(O.draft) !== JSON.stringify(draftOf(t))) { return 1; }
    return daysIdx(O.draft) === 0 ? 2 : 0;
}
// Next time a timer starts the heater (on the heater's clock), e.g. "Mon 07:00".
function nextStart() {
    const hn = new Date(heaterNow());
    const nowMin = ((hn.getDay() + 6) % 7) * 1440 + hn.getHours() * 60 + hn.getMinutes();
    let best = null;
    O.tm.forEach((t) => {
        if (!known(t)) { return; }
        const d = draftOf(t);
        if (daysIdx(d) === 0 || d.action === 1 || d.action === 3) { return; }
        const days = d.next ? [0, 1, 2, 3, 4, 5, 6] : d.set;
        days.forEach((day) => {
            let at = day * 1440 + d.start;
            if (at <= nowMin) { at += 10080; }
            if (d.next && at - nowMin > 1440) { return; }                      // once: only the next occurrence
            if (best === null || at < best) { best = at; }
        });
    });
    if (best === null) { return ''; }
    const m = best % 10080;
    return (T.days || WEB_DAYS)[Math.floor(m / 1440)] + ' ' + hhmm(m % 1440);
}
// Everything these cards know, as exact values in one text (JSON), for the heater tab (dev/plugin). It is written
// into the Name field of the Options switch, which no screen shows because the switch has a custom name.
//   sel, st: the timer being edited (0 = first) and its status (the index in tmrstatus)
//   d, t:    the edited timer, and the heater's 14 timers (null = not read yet), each as
//            [action, start, stop, days (index in tmrdays), temperature, days of the week (0 = Monday)]
//   next:    the next start, "Mon 07:00"; clock: the heater's clock; left, kind: the running delay in minutes
//   frost:   1 once the heater has reported its frost settings
function info() {
    const code = (d) => [d.action, d.start, d.stop, daysIdx(d), d.temp, d.next ? [] : d.set];
    const t = [];
    for (let i = 0; i < 14; i++) { t.push(known(O.tm[i]) ? code(draftOf(O.tm[i])) : null); }
    const left = Math.ceil(delayLeft() / 60), hn = new Date(heaterNow());
    return JSON.stringify({ sel: O.sel, st: statusIdx(), d: O.draft ? code(O.draft) : null, t: t, next: nextStart(),
        clock: O.dtOff === null ? '' : hhmm(hn.getHours() * 60 + hn.getMinutes()),
        left: left, kind: left ? O.dl.kind : '', frost: ['FrostOn', 'FrostRise', 'FrostMaxHz', 'FrostSoak', 'FrostStart', 'FrostStop']
            .every((k) => O.h[k] !== undefined) ? 1 : 0 });
}
function cardOpen(opener) {
    if (!online() || !O.open[opener]) { return false; }
    const p = CONF.parent[opener];
    return p ? cardOpen(p) : true;
}
function rowRule(role) {
    const h = O.h, d = O.draft;
    switch (role) {
        case 'froston': return h.FrostOn !== undefined;
        case 'frostmode': return h.FrostRise !== undefined;
        case 'frosttarget': return h.FrostOn !== undefined && h.FrostRise !== undefined && Number(h.FrostRise) !== 0;
        case 'frostmax': return h.FrostMaxHz !== undefined;
        case 'frostsoak': return h.FrostSoak !== undefined;
        case 'frostfrom': return h.FrostStart !== undefined && h.FrostStop !== undefined;
        case 'frostuntil': return frostWindow() !== null;
        case 'tmraction': case 'tmrdays': case 'tmrtemp': case 'tmrsave': return !!d;
        case 'tmrstart': return !!d && d.action !== 1;
        case 'tmrstop': return !!d && d.action !== 2;
        case 'delaystart': return delayKind() === 'Awake';
        case 'delaystop': return delayKind() === 'Snooze';
        case 'delayleft': return delayLeft() > 0;
        default: return true;
    }
}

function render() {
    const on = online();
    ROLES.forEach((role) => {
        const c = cardOf[role];
        write(role, 'show', c ? cardOpen(c.opener) && rowRule(role) : on);
        if (isOpener(role)) { write(role, 'v', O.open[role] ? 1 : 0); }
    });
    write('options', 'info', on ? info() : '');
    if (!on) { return; }
    const h = O.h;
    // Frost Mode card
    if (h.FrostOn !== undefined) { const v = Math.round(Number(h.FrostOn)); choose('froston', v - 1, v + ' °C'); }
    if (h.FrostRise !== undefined) {
        const rise = Number(h.FrostRise);
        choose('frostmode', rise > 0 ? 0 : (rise < 0 ? 1 : 2), null);
        if (rise !== 0 && h.FrostOn !== undefined) { const t = Number(h.FrostOn) + Math.abs(rise); choose('frosttarget', t - 2, t + ' °C'); }
    }
    if (h.FrostMaxHz !== undefined) {
        const lo = hnum('MinUserPower') || 8, hi = hnum('MaxUserPower') || 35;
        const pct = hi > lo ? Math.round((Number(h.FrostMaxHz) - lo) / (hi - lo) * 100) : 100;
        choose('frostmax', pct % 10 === 0 ? pct / 10 - 1 : null, pct + ' %');
    }
    if (h.FrostSoak !== undefined) {
        const min = Math.round(Number(h.FrostSoak) / 60000);
        choose('frostsoak', min % 5 === 0 ? min / 5 : null, min + ' min');
    }
    if (h.FrostStart !== undefined && h.FrostStop !== undefined) {
        const win = frostWindow();
        if (!win) { choose('frostfrom', 0, null); }
        else {
            choose('frostfrom', win.from % 15 === 0 ? win.from / 15 + 1 : null, hhmm(win.from));
            choose('frostuntil', win.until % 15 === 0 ? win.until / 15 : null, hhmm(win.until));
        }
    }
    // Schedule card
    if (has('tmrsel')) {
        if (CONF.liveLabels) { write('tmrsel', 'labels', CONF.rows.tmrsel.labels.map((l, i) => summary(i))); }
        write('tmrsel', 'v', O.sel);
        const d = O.draft;
        if (d) {
            write('tmraction', 'v', d.action);
            choose('tmrstart', d.start % 15 === 0 ? d.start / 15 : null, hhmm(d.start));
            choose('tmrstop', d.stop % 15 === 0 ? d.stop / 15 : null, hhmm(d.stop));
            const di = daysIdx(d);
            if (di === 5 && CONF.liveLabels) { write('tmrdays', 'labels', CONF.rows.tmrdays.labels.slice(0, 5).concat([dayList(d.set)])); }
            write('tmrdays', 'v', di);
            const tl = CONF.rows.tmrtemp.labels.length;                          // usual, 8..25 °C, fixed power
            choose('tmrtemp', d.temp === 0 ? 0 : (d.temp < 0 ? tl - 1 : (d.temp >= 8 && d.temp <= 25 ? d.temp - 7 : null)), d.temp + ' °C');
        }
        write('tmrstatus', 'v', statusIdx());
    }
    // Delayed Start/Stop card
    const left = delayLeft(), kind = delayKind();
    const leftMin = Math.ceil(left / 60);
    let idx = 0;
    if (left > 0) {
        if (O.picked && O.picked.kind === kind) { idx = O.picked.idx; }
        else { idx = CONF.delayMin.findIndex((m) => m >= leftMin); if (idx < 0) { idx = CONF.delayMin.length - 1; } }
    }
    write('delaystart', 'v', kind === 'Awake' ? idx : 0);
    write('delaystop', 'v', kind === 'Snooze' ? idx : 0);
    if (has('delayleft') && left > 0) {
        if (CONF.rows.delayleft.type === 0) { write('delayleft', 'labels', [hmText(leftMin)]); write('delayleft', 'v', 0); }
        else { write('delayleft', 'v', leftMin); }
    }
    // Names that carry a state (live_names)
    if (CONF.liveNames) {
        const name = (r, extra) => { if (has(r)) { write(r, 'name', CONF.rows[r].name + (extra ? ' · ' + extra : '')); } };
        const frostOn = hnum('FrostEnable') === 1;
        const dtext = left > 0 ? fmt(kind === 'Awake' ? T.start_in : T.stop_in, { left: hmText(leftMin) }) : '';
        name('options', [frostOn ? T.options_frost : '', dtext].filter((x) => x).join(' · '));
        if (hnum('FrostEnable') !== undefined) { name('frostopen', frostOn ? fmt(T.frost_on, { t: O.h.FrostOn }) : T.frost_off); }
        const nx = nextStart();
        name('schedopen', nx ? fmt(T.next, { when: nx }) : '');
        name('delayopen', left > 0 ? hmText(leftMin) : '');
        const hn = new Date(heaterNow());
        name('clocksync', O.dtOff === null ? '' : fmt(T.heater_clock, { time: hhmm(hn.getHours() * 60 + hn.getMinutes()) }));
    }
}

// ---- touches -----------------------------------------------------------------------------------------
function setOpen(role, on) {
    O.open[role] = on;
    const close = (p) => Object.keys(CONF.parent).forEach((o) => { if (CONF.parent[o] === p) { O.open[o] = false; close(o); } });
    if (!on) { close(role); }
    else if (CONF.parent[role]) {                                                // one detail card at a time
        Object.keys(CONF.parent).forEach((o) => { if (o !== role && CONF.parent[o] === CONF.parent[role]) { O.open[o] = false; close(o); } });
    }
    if (!cardOpen('schedopen')) { dropDraft(); }
}
function dropDraft() { const t = O.tm[O.sel]; O.draft = known(t) ? draftOf(t) : null; O.conflict = 0; }
function closeAll() { Object.keys(O.open).forEach((k) => { O.open[k] = false; }); dropDraft(); }

function frostSend(o) {                     // as the heater's web page (sendFrostUpdate): wrapper, values with NVsave
    send({ FrostCommand: 1, FrostEnable: hnum('FrostEnable') ? 1 : 0 });
    send(Object.assign(o, { NVsave: 8861 }));
    send({ FrostCommand: 0 });
}
function frostPick(role, v) {
    const h = O.h, rise = Number(h.FrostRise), size = Math.abs(rise) || 4;
    const labels = CONF.rows[role].labels;
    if (v >= labels.length) { return false; }                                    // the extra entry: nothing to change
    if (role === 'froston') { frostSend({ FrostOn: v + 1 }); }
    else if (role === 'frostmode') { frostSend({ FrostRise: v === 0 ? size : (v === 1 ? -size : 0) }); }
    else if (role === 'frosttarget') {
        const t = v + 2, on = Number(h.FrostOn);
        if (!(t > on) || rise === 0) { return false; }                           // the target must be above the start
        frostSend({ FrostRise: rise < 0 ? -(t - on) : t - on });
    } else if (role === 'frostmax') {
        const lo = hnum('MinUserPower') || 8, hi = hnum('MaxUserPower') || 35;
        frostSend({ FrostMaxHz: Math.round(lo + (v + 1) * 10 / 100 * (hi - lo)) });
    } else if (role === 'frostsoak') { frostSend({ FrostSoak: v * 5 * 60000 }); }
    else if (role === 'frostfrom') {
        const win = frostWindow();
        if (v === 0) { frostSend({ FrostStart: '00:00', FrostStop: '00:00' }); }    // the same = always
        else {
            const from = (v - 1) * 15, until = win ? win.until : (from + 720) % 1440;   // from Always: until 12 h later
            frostSend({ FrostStart: hhmm(from), FrostStop: hhmm(until) });
        }
    } else if (role === 'frostuntil') {
        const win = frostWindow();
        if (!win) { return false; }
        frostSend({ FrostStart: hhmm(win.from), FrostStop: hhmm(v * 15) });
    }
    return true;
}
function selectTimer(v) {
    if (v < 0 || v > 13) { return false; }
    O.sel = v; O.reload = true; O.conflict = 0;
    const t = O.tm[v];
    O.draft = known(t) ? draftOf(t) : null;
    send({ TQuery: v + 1 });                                                      // read it again: it may have changed on the heater
    return true;
}
function editDraft(role, v) {
    const d = O.draft;
    if (!d) { return false; }
    const n = CONF.rows[role].labels.length;
    if (role === 'tmraction') { if (v > 3) { return false; } d.action = v; }
    else if (role === 'tmrstart' || role === 'tmrstop') { if (v >= 96) { return false; } d[role === 'tmrstart' ? 'start' : 'stop'] = v * 15; }
    else if (role === 'tmrdays') {
        if (v === 5 || v > 5) { return daysIdx(d) === 5 && v === 5; }           // Other days: only shows what the heater has
        d.next = v === 1; d.set = v >= 2 ? DAYSETS[v].slice() : []; d.repeat = v >= 2 ? 1 : 0;
    } else if (role === 'tmrtemp') {
        if (v === n - 1) { return d.temp < 0; }                                  // Fixed power: only shows what the heater has
        if (v >= n) { return false; }
        d.temp = v === 0 ? 0 : v + 7;
    }
    O.conflict = 0;
    return true;
}
function save() {
    const d = O.draft;
    if (!d) { return false; }
    const n = O.sel + 1;
    const hm = (m) => Math.floor(m / 60) + ':' + (m % 60);                        // as the heater's web page writes it
    const days = d.next ? 'Next' : (d.set.length ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
        .filter((x) => d.set.indexOf(WEB_DAYS.indexOf(x)) >= 0).join(',') : 'None');
    send({ TimerStart: n + ' ' + hm(d.start), TimerStop: n + ' ' + hm(d.stop), TimerRepeat: n + ' ' + d.repeat,
           TimerDays: n + ' ' + days, TimerTemp: n + ' ' + d.temp, TimerMode: n + ' ' + ((d.action & 3) | (d.gpio & 12)),
           TimerConflict: n, NVsave: 8861 });
    send({ TQuery: n });                                                         // read back what the heater stored
    O.tm[O.sel] = {};                                                            // "Reading" until it answers
    O.reload = true; O.conflict = 0;
    return true;
}
function delayPick(role, v) {
    const kind = role === 'delaystart' ? 'Awake' : 'Snooze';
    if (v < 0 || v >= CONF.delayMin.length) { return false; }
    const o = {};
    o[kind] = CONF.delayMin[v];                                                   // minutes, as the heater's web page sends
    if (v === 0 && !(delayLeft() > 0)) { return false; }
    send(o);
    O.picked = v === 0 ? null : { kind: kind, idx: v };
    return true;
}
function clockCheck() {
    if (!O.clock || !online() || guarded() || !O.clockDue) { return; }
    const gx = new Date(now);
    if (gx.getFullYear() < 2026) { return; }                                      // the GX clock looks unset
    if (O.dtOff === null && now - (O.onlineAt || now) < 60000) { return; }        // wait a minute for the heater's DateTime
    O.clockDue = false; O.clockAt = now;
    if (O.dtOff !== null && Math.abs(O.dtOff) <= 60000) { return; }               // within a minute: leave it
    const t = new Date(now + 2000);                                               // as the web page's "Set clock"
    send({ DateTime: pad2(t.getDate()) + '/' + pad2(t.getMonth() + 1) + '/' + t.getFullYear() + ' ' +
        pad2(t.getHours()) + ':' + pad2(t.getMinutes()) + ':' + pad2(t.getSeconds()) });
    O.dtOff = 0;
}

function touch(role, v) {
    const row = CONF.rows[role];
    if (!row || !row.options || !isFinite(v)) { return 'unknown'; }
    if (role === 'clocksync') {                     // a setting kept by the switch itself: learned even during the guard
        const on = v === 1;
        if (on && !O.clock) { O.clockDue = true; }
        O.clock = on;
        if (on && !guarded()) { O.lastTouch = now; }
        return on ? 'clock sync on' : 'clock sync off';
    }
    const w = O.w[role] || {};
    const k = JSON.stringify(v);
    w.last = k;
    const seen = (w.hist || []).findIndex((x) => x.v === k && now - x.at < ECHO_MS);
    if (seen >= 0) { w.hist.splice(0, seen + 1); }
    if (w.v === k || seen >= 0) { return 'echo'; }                                // the switch repeats the flow
    if (row.type === 0 && v !== 1) { return 'released'; }                         // momentary: act on the press only
    if (guarded()) { snap(role); return 'startup guard'; }
    if (!online()) { snap(role); return 'heater offline'; }
    O.lastTouch = now;
    let ok;
    if (isOpener(role)) { setOpen(role, v === 1); ok = true; }
    else if (/^frost/.test(role)) { ok = frostPick(role, v); }
    else if (role === 'tmrsel') { ok = selectTimer(v); }
    else if (role === 'tmrsave') { ok = save(); }
    else if (/^tmr/.test(role)) { ok = editDraft(role, v); }
    else if (/^delay(start|stop)$/.test(role)) { ok = delayPick(role, v); }
    if (row.type !== 0) {
        if (!ok) { snap(role); }
        else { w.v = k; w.hist = []; O.w[role] = w; }                            // the switch shows it already
    }
    return ok ? 'ok' : 'not taken';
}

// ---- messages ----------------------------------------------------------------------------------------
let note = '';
const sw = String(msg.topic).match(/^ab-([a-z0-9]+)\/(state|selected)$/);
if (sw) {
    note = sw[1] + ': ' + touch(sw[1], Number(msg.payload));
} else if (msg.topic === '_tick') {
    O.ticks += 1;
    // A switch left on another value than the flow's (a touch taken for an echo): write the flow's value again.
    Object.keys(O.w).forEach((r) => { const w = O.w[r]; if (w.last !== undefined && w.v !== undefined && w.last !== w.v) { snap(r); delete w.last; } });
    if (O.ticks % 4 === 0) { O.w = {}; }           // once a minute write everything again (a restarted node comes back as built)
    if (O.open.options && now - O.lastTouch > AUTO_CLOSE) { closeAll(); note = 'closed after 5 min without a touch'; }
    if (O.clock && now - O.clockAt > DAY) { O.clockDue = true; }
} else {
    const parts = String(msg.topic).split('/');
    if (parts.length >= 2 && S && S.prefix && parts[0] === S.prefix) {
        if (parts[1] === 'sts' && parts.length === 3) { store(parts[2], msg.payload); }
        else if (parts[1] === 'JSONout') {
            let o = msg.payload;
            if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = null; } }
            if (o && typeof o === 'object') { Object.keys(o).forEach((k) => store(k, o[k])); }
        }
    }
}

// Online and offline, as the heater code sees it.
const on = online();
if (on && !O.online) {
    O.onlineAt = now; O.clockDue = true; O.reload = true;
    for (let n = 1; n <= 14; n++) { send({ TQuery: n }); }                       // read the heater's timers
}
if (!on && O.online) {                                                           // forget everything, close every card
    closeAll(); O.h = {}; O.tm = []; O.draft = null; O.dl = null; O.picked = null; O.dtOff = null; O.conflict = 0;
}
O.online = on;
clockCheck();
render();

flow.set('abo', O);
node.status({ fill: on ? 'green' : 'grey', shape: 'dot', text: note || (O.open.options ? 'options open' : (on ? 'ready' : 'heater offline')) });
return outs.map((a) => (a.length ? a : null));
