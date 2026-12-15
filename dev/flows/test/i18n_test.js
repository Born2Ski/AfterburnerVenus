// Checks each translated Pi flow (afterburner-pi5.<lang>.json) against the English one: the same nodes,
// IDs, wiring and logic; only the texts the screen shows differ, and every one of them is translated.
// Run from the project folder:  node flows/test/i18n_test.js
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..');
const EN = JSON.parse(fs.readFileSync(path.join(DIR, 'afterburner-pi5.json'), 'utf8'));
const TEXT_KEYS = ['customname', 'group', 'labels', 'primary_label', 'unit',
    'switch_1_customname', 'switch_1_group', 'switch_1_label', 'switch_1_unit'];
const SAME_IN_EVERY_LANGUAGE = /^(\d\d\. )?(Sensor \d|Offline|Status|Timer)$|^E-\d\d |^(\/|Hz$|W$|V$|A$|%$|hPa$|m$|min$)|^$/;
const SAME_LABEL = /^\d\d:\d\d$|^\d+( °C| %| min)?$/;          // times and numbers in the options dropdowns
// The options code carries its texts in one @build line (CONF); compared without it, then checked on its own.
const CONF_LINE = /const CONF = (\{.*\}); \/\/ @build/;

let fails = 0;
function check(name, cond) { console.log((cond ? 'PASS  ' : 'FAIL  ') + name); if (!cond) { fails += 1; } }
const strip = (n) => {
    const c = Object.assign({}, n); TEXT_KEYS.forEach((k) => delete c[k]);
    if (c.func) { c.func = c.func.replace(CONF_LINE, ''); }
    return JSON.stringify(c);
};

const langs = fs.readdirSync(DIR).map((f) => f.match(/^afterburner-pi5\.([a-z]{2})\.json$/)).filter(Boolean).map((m) => m[1]);
check('at least one translated flow exists (' + langs.join(', ') + ')', langs.length > 0);
langs.forEach((lang) => {
    const T = JSON.parse(fs.readFileSync(path.join(DIR, 'afterburner-pi5.' + lang + '.json'), 'utf8'));
    const byId = Object.fromEntries(T.map((n) => [n.id, n]));
    check(lang + ': same node IDs as English', T.length === EN.length && EN.every((n) => byId[n.id]));
    check(lang + ': nodes identical apart from their texts (types, wiring, positions, logic)', EN.every((n) => byId[n.id] && strip(n) === strip(byId[n.id])));
    const untranslated = [];
    EN.forEach((n) => {
        TEXT_KEYS.forEach((k) => {
            if (typeof n[k] !== 'string' || n[k] === '') { return; }
            const en = n[k], tr = byId[n.id][k];
            if (k === 'labels' || k === 'switch_1_label') {
                const a = en.startsWith('[') ? JSON.parse(en) : en.split(','), b = tr.startsWith('[') ? JSON.parse(tr) : tr.split(',');
                if (a.length !== b.length) { untranslated.push(n.name + '.' + k + ' (count)'); }
                a.forEach((x, i) => { if (x === b[i] && !SAME_IN_EVERY_LANGUAGE.test(x) && !SAME_LABEL.test(x)) { untranslated.push(n.name + '.' + k + ': ' + x); } });
            } else if (en === tr && !SAME_IN_EVERY_LANGUAGE.test(en)) {
                untranslated.push(n.name + '.' + k + ': ' + en);
            }
        });
    });
    check(lang + ': every text on the screen is translated' + (untranslated.length ? ' (missing: ' + untranslated.join('; ') + ')' : ''), untranslated.length === 0);
    const opt = EN.find((n) => n.name === 'options → screen and heater');
    if (opt) {
        const ce = JSON.parse(opt.func.match(CONF_LINE)[1]), ct = JSON.parse(byId[opt.id].func.match(CONF_LINE)[1]);
        const same = Object.keys(ce.text).filter((k) => JSON.stringify(ce.text[k]) === JSON.stringify(ct.text[k]) && !/^(min|timer_stop|timer_start)$/.test(k));
        check(lang + ': the options code\'s runtime texts are translated' + (same.length ? ' (same as English: ' + same.join(', ') + ')' : ''), same.length === 0);
        const names = Object.keys(ce.rows).filter((r) => ct.rows[r].name === ce.rows[r].name && !SAME_IN_EVERY_LANGUAGE.test(ce.rows[r].name));
        check(lang + ': the options code uses the translated row names' + (names.length ? ' (not: ' + names.join(', ') + ')' : ''), names.length === 0);
        check(lang + ': ... and the translated labels (e.g. Days, Status)', ct.rows.tmrdays.labels[0] !== ce.rows.tmrdays.labels[0]
            && ct.rows.tmrdays.labels.length === ce.rows.tmrdays.labels.length);
    }
});
console.log(fails ? fails + ' FAILED' : '\nALL PASSED');
process.exit(fails ? 1 : 0);
