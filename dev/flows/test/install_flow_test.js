// Tests the package's install-flow.js against a made-up flow of the user's own (fixtures/other-user-flow.json)
// plus the Afterburner tab of v1.5 (this repository, commit 30d24f9) as the "old version".
// Run from the dev folder:  node flows/test/install_flow_test.js
'use strict';
const fs = require('fs');

const path = require('path');
const http = require('http');
const { execFile, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const TOOL = path.join(ROOT, '..', 'install-flow.js');
const NEW = path.join(ROOT, 'flows', 'afterburner-pi5.json');
const AB = JSON.parse(fs.readFileSync(NEW, 'utf8'));
const OTHERS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'other-user-flow.json'), 'utf8'));
const OLD = JSON.parse(execFileSync('git', ['show', '30d24f9:flows/afterburner.json'], { cwd: ROOT }).toString());
const TAB = AB.find((n) => n.type === 'tab').id;
const mine = (n) => n.id === TAB || n.z === TAB || (!n.z && AB.some((a) => a.id === n.id));

let fails = 0;
function check(name, cond) { console.log((cond ? 'PASS  ' : 'FAIL  ') + name); if (!cond) { fails += 1; } }
const stable = (v) => (Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
        : JSON.stringify(v));
const sameSet = (a, b) => stable(a.slice().sort((x, y) => (x.id < y.id ? -1 : 1))) === stable(b.slice().sort((x, y) => (x.id < y.id ? -1 : 1)));
function run(args, env) {
    return new Promise((resolve) => {
        execFile('node', [TOOL].concat(args), { env: Object.assign({}, process.env, env || {}) }, (err, stdout) => {
            resolve({ code: err ? err.code : 0, out: stdout.trim() });
        });
    });
}

// Scratch files stay inside dev/ (git-ignored), never in the system temp folder.
const SCRATCH = path.join(ROOT, '.test-tmp');

async function fileTests() {
    fs.mkdirSync(SCRATCH, { recursive: true });
    const dir = fs.mkdtempSync(path.join(SCRATCH, 'ab-flow-'));
    const f = path.join(dir, 'flows.json');
    fs.writeFileSync(f, JSON.stringify(OTHERS.concat(OLD), null, 4));

    let r = await run(['install', '--check', NEW, f]);
    check('file: --check sees the old version needs a change (exit 4)', r.code === 4);
    r = await run(['install', '--file', NEW, f]);
    let now = JSON.parse(fs.readFileSync(f, 'utf8'));
    check('file: install replaces the old tab with the new one', r.code === 0 && sameSet(now.filter(mine), AB));
    check('file: the other flow is untouched', sameSet(now.filter((n) => !mine(n)), OTHERS));
    check('file: no node of the old version is left over', now.length === OTHERS.length + AB.length);
    check('file: a backup of the previous flows.json was kept', sameSet(JSON.parse(fs.readFileSync(f + '.before-afterburner', 'utf8')), OTHERS.concat(OLD)));
    r = await run(['install', '--check', NEW, f]);
    check('file: --check now says up to date (exit 0)', r.code === 0);
    const before = fs.readFileSync(f, 'utf8');
    r = await run(['install', '--file', NEW, f]);
    check('file: installing the same version again changes nothing', r.code === 0 && /unchanged/.test(r.out) && fs.readFileSync(f, 'utf8') === before);

    r = await run(['remove', '--file', NEW, f]);
    now = JSON.parse(fs.readFileSync(f, 'utf8'));
    check('file: remove leaves exactly the other flow', r.code === 0 && sameSet(now, OTHERS));
    r = await run(['remove', '--check', NEW, f]);
    check('file: --check after remove says nothing left (exit 0)', r.code === 0);

    const g = path.join(dir, 'fresh', 'flows.json');
    r = await run(['install', '--file', NEW, g]);
    now = JSON.parse(fs.readFileSync(g, 'utf8'));
    check('file: no flows.json yet: Venus default victron-client + the tab', r.code === 0 && now.length === AB.length + 1 && now.some((n) => n.type === 'victron-client'));

    const clashFile = path.join(dir, 'clash.json');
    const clash = OTHERS.concat([{ id: AB.find((n) => n.z === TAB).id, type: 'debug', z: 'someOtherTab', wires: [] }]);
    fs.writeFileSync(clashFile, JSON.stringify(clash));
    const clashBefore = fs.readFileSync(clashFile, 'utf8');
    r = await run(['install', '--file', NEW, clashFile]);
    check('file: an id used by another flow stops the install, file untouched', r.code === 1 && /clash/.test(r.out) && fs.readFileSync(clashFile, 'utf8') === clashBefore);
}

// A stand-in for Node-RED's admin API: GET/POST /flows (v2), optionally demanding a login.
function fakeNodeRed(initial, needLogin) {
    const state = { rev: 'r1', flows: initial, posts: [] };
    const server = http.createServer((req, res) => {
        if (needLogin) { res.writeHead(401); res.end(); return; }
        if (req.method === 'GET' && req.url === '/flows') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ rev: state.rev, flows: state.flows }));
            return;
        }
        if (req.method === 'POST' && req.url === '/flows') {
            let body = '';
            req.on('data', (c) => { body += c; });
            req.on('end', () => {
                const b = JSON.parse(body);
                state.posts.push({ headers: req.headers, body: b });
                if (b.rev !== state.rev) { res.writeHead(409); res.end('{"code":"version_mismatch"}'); return; }
                state.flows = b.flows; state.rev = 'r' + (state.posts.length + 1);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ rev: state.rev }));
            });
            return;
        }
        res.writeHead(404); res.end();
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, state, url: 'http://127.0.0.1:' + server.address().port })));
}

async function apiTests() {
    const nr = await fakeNodeRed(OTHERS.concat(OLD), false);
    const env = { AB_NODE_RED_API: nr.url };
    let r = await run(['install', '--api', NEW], env);
    const p = nr.state.posts[0];
    check('api: install deploys once', r.code === 0 && /deployed/.test(r.out) && nr.state.posts.length === 1);
    check('api: deploy type "nodes" (only changed nodes restart), API v2, current rev sent',
        p && p.headers['node-red-deployment-type'] === 'nodes' && p.headers['node-red-api-version'] === 'v2' && p.body.rev === 'r1');
    check('api: posted flows = the other flow untouched + the new tab', p && sameSet(p.body.flows, OTHERS.concat(AB)));
    r = await run(['install', '--api', NEW], env);
    check('api: same version again: no deploy at all', r.code === 0 && /unchanged/.test(r.out) && nr.state.posts.length === 1);
    r = await run(['remove', '--api', NEW], env);
    check('api: remove deploys the other flow only', r.code === 0 && sameSet(nr.state.flows, OTHERS) && nr.state.posts.length === 2);
    nr.server.close();

    const locked = await fakeNodeRed(OTHERS, true);
    r = await run(['install', '--api', NEW], { AB_NODE_RED_API: locked.url });
    check('api: GX password set (401): exit 3 so setup falls back to flows.json', r.code === 3 && /login/.test(r.out));
    locked.server.close();

    r = await run(['install', '--api', NEW], { AB_NODE_RED_API: 'http://127.0.0.1:9' });
    check('api: Node-RED not running: exit 3 so setup falls back to flows.json', r.code === 3);
}

(async () => {
    await fileTests();
    await apiTests();
    console.log(fails ? fails + ' FAILED' : '\nALL PASSED');
    process.exit(fails ? 1 : 0);
})();
