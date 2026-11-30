// Layout check over the Chrome DevTools Protocol (headless Chrome, no extra packages).
// usage: node layout-check.mjs <outDir> <path>=<cta selector>[,<cta selector>] ...
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = 'http://127.0.0.1:9292';
const PORT = 9333;
const SIZES = process.env.SIZES ? JSON.parse(process.env.SIZES) : [[1280, 720], [1440, 900], [1888, 826], [1920, 1080], [375, 812]];
const out = process.argv[2];
const pages = process.argv.slice(3).map((a) => { const [p, s] = a.split('='); return { path: p, ctas: (s || '').split(',').filter(Boolean) }; });
mkdirSync(out, { recursive: true });

const running = await fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true, () => false);
const chrome = running ? null : spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(out, 'profile')}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl;
for (let i = 0; i < 150 && !wsUrl; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const waiting = new Map();
const listeners = [];
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
  else listeners.forEach((l) => l(msg));
});
const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; waiting.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Page.enable');
await send('Emulation.setScrollbarsHidden', { hidden: true });

const CLIPPED = `[...document.querySelectorAll('#MainContent *')].filter(e=>{const c=getComputedStyle(e);
  return /(hidden|clip)/.test(c.overflow+c.overflowY)&&e.scrollHeight>e.clientHeight+4&&e.clientHeight>50})
  .map(e=>e.className)`;

const results = [];
for (const { path, ctas } of pages) {
  for (const [w, h] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    const loaded = new Promise((r) => { const l = (m) => { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); r(); } }; listeners.push(l); });
    await send('Page.navigate', { url: BASE + path });
    await Promise.race([loaded, sleep(20000)]);
    await sleep(2500);
    const clipped = await evaluate(CLIPPED);
    const scroll = await evaluate('[document.documentElement.scrollWidth, window.innerWidth]');
    const ctaState = [];
    for (const sel of ctas) {
      const r = await evaluate(`(async () => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing';
        el.scrollIntoView({block:'center', behavior:'instant'}); await new Promise(r=>setTimeout(r,300)); const b = el.getBoundingClientRect();
        const cx = b.left + b.width/2, cy = b.top + b.height/2; const hit = document.elementFromPoint(cx, cy);
        let clippedBy = null; for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p);
          if (/(hidden|clip)/.test(c.overflow+c.overflowY)) { const pb = p.getBoundingClientRect(); if (b.top < pb.top - 1 || b.bottom > pb.bottom + 1 || b.left < pb.left - 1 || b.right > pb.right + 1) { clippedBy = p.className; break; } } }
        return { w: Math.round(b.width), h: Math.round(b.height), onScreen: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth,
          clickable: !!hit && (hit === el || el.contains(hit)), clippedBy }; })()`);
      ctaState.push([sel, r]);
    }
    if (process.env.EXTRA) console.log('EXTRA', JSON.stringify(await evaluate(process.env.EXTRA)));
    await evaluate('window.scrollTo(0,0)');
    await sleep(200);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(out, `${path.replace(/\W+/g, '_')}_${w}x${h}.png`);
    writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
    const ok = Array.isArray(clipped) && clipped.length === 0 && scroll[0] === scroll[1] &&
      ctaState.every(([, r]) => r && r !== 'missing' && r.onScreen && r.clickable && !r.clippedBy);
    results.push({ path, size: `${w}x${h}`, ok, clipped, scroll, ctas: ctaState, file });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${path} ${w}x${h} clipped=${JSON.stringify(clipped)} scrollWidth/innerWidth=${scroll} ctas=${JSON.stringify(ctaState)}`);
  }
}
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1));
ws.close();
chrome?.kill();
process.exit(results.every((r) => r.ok) ? 0 : 1);
