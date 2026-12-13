// Records the demo twice (256-codepoint ranges, then cjk-glyph-packs) in headless Chrome on a throttled
// network, and writes a side-by-side GIF. No dependencies: Chrome DevTools Protocol over Node's WebSocket.
//
//   node demo/serve.mjs 8766 &
//   node demo/record/record.mjs [--chrome <path>] [--mbps 100] [--rtt 50] [--out docs/media/loading.gif]
//
// Writes the frames under demo/data/frames/ and the GIF; prints the measured numbers as JSON.

import {spawn} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';

const {values: opt} = parseArgs({options: {
    chrome: {type: 'string', default: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'},
    base: {type: 'string', default: 'http://localhost:8766/demo/'},
    query: {type: 'string', default: 'bbox=126.968994,37.561997,126.979980,37.570705'},
    mbps: {type: 'string', default: '100'},
    rtt: {type: 'string', default: '50'},
    out: {type: 'string', default: 'docs/media/loading.gif'},
    width: {type: 'string', default: '900'},
    height: {type: 'string', default: '560'}
}});
const repo = resolve(import.meta.dirname, '../..');
const W = Number(opt.width), H = Number(opt.height);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Chrome ---
const profile = mkdtempSync(join(tmpdir(), 'cjk-record-'));
const chrome = spawn(opt.chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--use-angle=swiftshader', '--ignore-certificate-errors', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
const wsUrl = await new Promise((res, rej) => {
    let buf = '';
    chrome.stderr.on('data', (d) => {
        buf += d;
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
        if (m) res(m[1]);
    });
    chrome.on('exit', () => rej(new Error('Chrome exited: ' + buf.slice(-500))));
});

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, {once: true}));
let nextId = 1;
const pending = new Map(), listeners = new Set();
ws.addEventListener('message', ({data}) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) {
        const {res, rej} = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
    } else for (const l of listeners) l(msg);
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, {res, rej});
    ws.send(JSON.stringify({id, method, params, sessionId}));
});

async function openPage() {
    const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
    const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
    const s = (m, p) => send(m, p, sessionId);
    await s('Page.enable');
    await s('Runtime.enable');
    await s('Emulation.setDeviceMetricsOverride', {width: W, height: H, deviceScaleFactor: 1, mobile: false});
    return {s, sessionId, targetId};
}

async function evaluate(s, expression) {
    const {result} = await s('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    return result.value;
}

// --- one recording ---
async function record(name, query) {
    const {s, sessionId, targetId} = await openPage();
    await s('Network.enable');
    await s('Network.setCacheDisabled', {cacheDisabled: true});
    await s('Network.emulateNetworkConditions', {offline: false, latency: Number(opt.rtt),
        downloadThroughput: Number(opt.mbps) * 1e6 / 8, uploadThroughput: 1e6 / 8});
    const dir = join(repo, 'demo/data/frames', name);
    rmSync(dir, {recursive: true, force: true});
    mkdirSync(dir, {recursive: true});
    const frames = [];
    const onFrame = (msg) => {
        if (msg.sessionId !== sessionId || msg.method !== 'Page.screencastFrame') return;
        const {data, metadata, sessionId: frameSession} = msg.params;
        const file = `${String(frames.length).padStart(4, '0')}.jpg`;
        writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
        frames.push({file, t: metadata.timestamp});  // seconds since the epoch
        send('Page.screencastFrameAck', {sessionId: frameSession}, sessionId).catch(() => {});
    };
    listeners.add(onFrame);
    await s('Page.startScreencast', {format: 'jpeg', quality: 85, maxWidth: W, maxHeight: H, everyNthFrame: 1});
    await s('Page.navigate', {url: `${opt.base}?${query}`});
    let result;
    for (let i = 0; i < 1200 && !result; i++) {
        await sleep(100);
        result = await evaluate(s, 'window.__result').catch(() => undefined);
    }
    const navStart = (await evaluate(s, 'performance.timeOrigin')) / 1000;
    await sleep(1500);
    await s('Page.stopScreencast');
    listeners.delete(onFrame);
    await send('Target.closeTarget', {targetId});
    // the video clock starts where the page's does: at navigation (performance.timeOrigin)
    for (const f of frames) f.t -= navStart;
    return {result, frames};
}

// one unrecorded load first, so neither recording pays for Chrome's and the base map's first connection
await record('warmup', `${opt.query}&packs=0`);
const ranges = await record('ranges', `${opt.query}&packs=0`);
const packs = await record('packs', opt.query);

// --- side-by-side GIF, composed and encoded in the page (it decodes JPEG for free) ---
writeFileSync(join(repo, 'demo/data/frames/index.json'), JSON.stringify({ranges, packs,
    caption: `${opt.mbps} Mbps, ${opt.rtt} ms RTT, cold cache · Seoul City Hall, one z15 tile`}));
const {s} = await openPage();
await s('Page.navigate', {url: new URL('record/compose.html', opt.base).href});
await sleep(500);
let gif;
for (let i = 0; i < 600 && !gif; i++) {
    await sleep(500);
    gif = await evaluate(s, 'window.__gif');
}
writeFileSync(resolve(repo, opt.out), Buffer.from(gif, 'base64'));
console.log(JSON.stringify({ranges: ranges.result, packs: packs.result, gif: opt.out,
    gifKB: Math.round(Buffer.from(gif, 'base64').length / 1024)}, null, 2));

ws.close();
chrome.kill();
await new Promise((r) => chrome.once('exit', r));
rmSync(profile, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
