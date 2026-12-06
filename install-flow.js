#!/usr/bin/env node
// Adds, replaces or removes the "Afterburner" Node-RED tab and leaves every other flow as it is.
// Called by the package's setup script. Three ways in:
//   --api    through Node-RED's admin API on 127.0.0.1:1880, like the editor's Import + Deploy
//            "modified nodes": the other flows keep running, and only Afterburner nodes that
//            changed restart. Exit 3 when the API cannot be used (Node-RED not running, or a GX
//            password is set): the caller then stops Node-RED and uses --file.
//   --file   edits flows.json directly. Node-RED must be stopped; the caller starts it again.
//   --check  exit 0 if flows.json already holds this version (install) / no Afterburner tab (remove),
//            exit 4 otherwise. Changes nothing.
// Usage: node install-flow.js install|remove --api|--file|--check <package flow file> [flows.json]
'use strict';
const fs = require('fs');
const path = require('path');

const [action, how, flowPath, flowsFile = '/data/home/nodered/.node-red/flows.json'] = process.argv.slice(2);
const API = process.env.AB_NODE_RED_API || 'http://127.0.0.1:1880';
const H = { 'Node-RED-API-Version': 'v2' };
const API_NOT_USABLE = 3;
const NEEDS_CHANGE = 4;

function done(msg, code) { console.log(msg); process.exit(code || 0); }
if (!['install', 'remove'].includes(action) || !['--api', '--file', '--check'].includes(how) || !flowPath) {
    done('usage: install-flow.js install|remove --api|--file|--check <flow file> [flows.json]', 1);
}

// ---- the package's flow: exactly one tab, plus config nodes (the MQTT broker) -------------------
const AB = JSON.parse(fs.readFileSync(flowPath, 'utf8'));
const tabs = AB.filter((n) => n.type === 'tab');
if (tabs.length !== 1) { done('package flow must contain exactly one tab', 1); }
const TAB = tabs[0].id;
const TOP = new Set(AB.filter((n) => !n.z).map((n) => n.id));   // the tab and its config nodes
const mine = (n) => TOP.has(n.id) || n.z === TAB;
if (!AB.every(mine)) { done('package flow has nodes outside its tab', 1); }

// Order- and key-order-independent comparison of two node lists.
function stable(v) {
    if (Array.isArray(v)) { return '[' + v.map(stable).join(',') + ']'; }
    if (v && typeof v === 'object') {
        return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    }
    return JSON.stringify(v);
}
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const same = (a, b) => stable(a.slice().sort(byId)) === stable(b.slice().sort(byId));
const upToDate = (list) => (action === 'install' ? same(list.filter(mine), AB) : !list.some(mine));

function merged(current) {
    const others = current.filter((n) => !mine(n));
    const ids = new Set(others.map((n) => n.id));
    const clash = AB.filter((n) => ids.has(n.id));
    if (clash.length) { done('node id clash with another flow, nothing changed: ' + clash.map((n) => n.id).join(','), 1); }
    return { others: others, next: action === 'install' ? others.concat(AB) : others };
}

// ---- --api ----------------------------------------------------------------------------------------
async function getFlows() {
    let r;
    try { r = await fetch(API + '/flows', { headers: H, signal: AbortSignal.timeout(15000) }); }
    catch (e) { done('Node-RED API not reachable (' + e.message + ')', API_NOT_USABLE); }
    if (r.status === 401 || r.status === 403) { done('Node-RED API needs a login (GX password set)', API_NOT_USABLE); }
    if (!r.ok) { done('Node-RED API answered HTTP ' + r.status, API_NOT_USABLE); }
    return r.json();
}

async function viaApi() {
    const cur = await getFlows();
    if (upToDate(cur.flows)) {
        done(action === 'install' ? 'unchanged: the Afterburner tab is already this version' : 'nothing to remove');
    }
    const m = merged(cur.flows);
    const p = await fetch(API + '/flows', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', 'Node-RED-Deployment-Type': 'nodes' }, H),
        body: JSON.stringify({ rev: cur.rev, flows: m.next }),
        signal: AbortSignal.timeout(60000)
    });
    if (!p.ok) { done('deploy refused, nothing changed: HTTP ' + p.status + ' ' + (await p.text()), 1); }
    const after = (await getFlows()).flows;
    if (!upToDate(after)) { done('deployed, but Node-RED does not show the expected Afterburner tab', 1); }
    const warn = same(after.filter((n) => !mine(n)), m.others) ? '' : ' WARNING: other flows read back differently';
    done((action === 'install' ? 'deployed' : 'removed') + ' through the Node-RED API (modified nodes only)' + warn);
}

// ---- --file / --check -------------------------------------------------------------------------------
function readFile() {
    if (!fs.existsSync(flowsFile)) { return null; }
    const list = JSON.parse(fs.readFileSync(flowsFile, 'utf8'));
    if (!Array.isArray(list)) { done(flowsFile + ' is not a list of nodes, nothing changed', 1); }
    return list;
}

function viaFile() {
    let cur = readFile();
    if (cur === null) {
        if (action === 'remove') { done('no flows.json, nothing to remove'); }
        // What Venus OS writes into a new flows.json (node-red-venus.sh), so its default stays.
        cur = [{ id: 'victron-client-id', type: 'victron-client', showValues: true, contextStore: true, enablePolling: false }];
    }
    if (upToDate(cur)) { done(action === 'install' ? 'unchanged: flows.json already holds this version' : 'nothing to remove'); }
    const m = merged(cur);
    if (fs.existsSync(flowsFile)) { fs.copyFileSync(flowsFile, flowsFile + '.before-afterburner'); }
    const tmp = flowsFile + '.afterburner-tmp';
    fs.mkdirSync(path.dirname(flowsFile), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(m.next, null, 4));
    try {                                      // Node-RED runs as its own user and must be able to write it
        const st = fs.statSync(path.dirname(flowsFile));
        fs.chownSync(tmp, st.uid, st.gid);
    } catch (e) { /* not root (tests) */ }
    fs.renameSync(tmp, flowsFile);             // all or nothing
    done((action === 'install' ? 'written to ' : 'removed from ') + flowsFile);
}

if (how === '--api') { viaApi().catch((e) => done('error: ' + e.message, 1)); }
else if (how === '--file') { viaFile(); }
else { const cur = readFile() || []; done(upToDate(cur) ? 'up to date' : 'change needed', upToDate(cur) ? 0 : NEEDS_CHANGE); }
