// Every card in a grid/slider has its grid column's width (±1px) and the first card starts at the
// grid's left edge. Clicks every tab of the "Five skincare steps" section.
// usage (while shopify theme dev serves 127.0.0.1:9292): node tools/card-width-check.mjs <width> <height>
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
const [W, H] = process.argv.slice(2, 4).map(Number);
const PORT = 9400 + (W % 13);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${tmpdir()}/avure-cw-profile-${W}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let url;
for (let i = 0; i < 150 && !url; i++) { await sleep(200); try { url = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
const ws = new WebSocket(url); await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map(); let loadR = null;
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); return; } if (m.method === 'Page.loadEventFired' && loadR) { loadR(); loadR = null; } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => { const r = (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result; if (r?.exceptionDetails) console.log("EVAL ERROR", r.exceptionDetails.exception?.description?.slice(0, 300)); return r?.result?.value; };
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 768 });
const go = async (path) => { const l = new Promise((r) => { loadR = r; }); await send('Page.navigate', { url: 'http://127.0.0.1:9292' + path }); await Promise.race([l, sleep(25000)]); await sleep(1800); };

// per visible card list: column widths vs card widths, first card's left vs the grid's content left
const MEASURE = `(() => {
  const cards = [...document.querySelectorAll('.product-card_container, .routines-card_container, .routin-product__card')].filter((c) => c.getClientRects().length);
  const groups = new Map();
  for (const c of cards) { const p = c.parentElement; if (!groups.has(p)) groups.set(p, []); groups.get(p).push(c); }
  const out = [];
  for (const [grid, list] of groups) {
    const cs = getComputedStyle(grid);
    const sec = grid.closest('.shopify-section');
    const name = (sec ? sec.id.replace('shopify-section-template--', '').replace(/^\\d+__/, '') : '') + ' > ' + (grid.className || grid.tagName).toString().split(' ')[0];
    const g = grid.getBoundingClientRect();
    const contentLeft = g.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) - grid.scrollLeft;
    let cols = null;
    if (cs.display.includes('grid')) cols = cs.gridTemplateColumns.split(' ').map(parseFloat);
    const rows = [];
    let bad = [];
    const first = list[0].getBoundingClientRect();
    const dLeft = Math.round((first.left - contentLeft) * 10) / 10;
    if (Math.abs(dLeft) > 1) bad.push('first card starts ' + dLeft + 'px from the grid edge');
    for (const c of list) {
      const r = c.getBoundingClientRect();
      let col = null;
      if (cols) {
        // the column this card sits in: from its left edge
        let x = contentLeft; const gap = parseFloat(cs.columnGap) || 0;
        for (const w of cols) { if (Math.abs(r.left - x) <= 1.5 || (r.left >= x - 1 && r.left < x + w)) { col = w; break; } x += w + gap; }
      } else if (cs.display.includes('flex')) {
        col = cs.flexDirection.startsWith('column') ? grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : null;
      } else col = grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      rows.push(Math.round(r.width * 10) / 10);
      if (col !== null && Math.abs(r.width - col) > 1) bad.push('card ' + (Math.round(r.width * 10) / 10) + ' vs column ' + (Math.round(col * 10) / 10));
      const img = c.querySelector('.product-image_container, .routines-card-image_container, .product-image__container');
      if (img && Math.abs(img.getBoundingClientRect().width - r.width) > 1) bad.push('image box ' + Math.round(img.getBoundingClientRect().width) + ' vs card ' + Math.round(r.width));
    }
    // the grid's width must come from its parent, not from the cards: hide everything inside the cards
    // and the grid must keep its width (a wrapper that shrinks to its content, e.g. in a centring flex
    // column, makes the cards size to their text)
    const hide = document.createElement('style');
    hide.textContent = '.product-card_container > *, .routines-card_container > *, .routin-product__card > * { display: none !important; }';
    document.head.append(hide);
    const gw2 = grid.getBoundingClientRect().width;
    hide.remove();
    if (Math.abs(gw2 - g.width) > 1) bad.push('grid width depends on the card content (' + Math.round(g.width) + 'px, ' + Math.round(gw2) + 'px with the cards emptied)');
    out.push({ inTabs: !!grid.closest('.skincare-steps__wrapper'), name, gridW: Math.round(g.width), display: cs.display, cols: cols ? [...new Set(cols.map((w) => Math.round(w * 10) / 10))] : null, widths: [...new Set(rows)], n: list.length, dLeft, bad });
  }
  return out;
})()`;

let fails = 0; const lines = [];
const report = (page, tab, res) => {
  for (const g of res) {
    const okk = g.bad.length === 0;
    if (!okk) fails++;
    lines.push(`${okk ? 'OK  ' : 'FAIL'} ${W} ${page}${tab ? ' [' + tab + ']' : ''} ${g.name} (${g.display}) n=${g.n} grid ${g.gridW} card ${JSON.stringify(g.widths)} col ${JSON.stringify(g.cols)} firstLeft ${g.dLeft}${okk ? '' : ' -> ' + g.bad.slice(0, 3).join('; ')}`);
  }
};
const pages = ['/', '/collections/all', '/pages/concerns/dry-skin', '/pages/routines-duos', '/products/nettoyant-a-lhuile'];
for (const p of pages) {
  await go(p);
  const tabs = await evaluate(`[...document.querySelectorAll('.skincare-steps__wrapper .step-selector [data-category]')].map((t) => t.textContent.trim())`);
  if (tabs && tabs.length) {
    report(p, '', (await evaluate(MEASURE)).filter((g) => !g.inTabs));
    const tabWidths = [];
    for (let i = 0; i < tabs.length; i++) {
      await evaluate(`document.querySelectorAll('.skincare-steps__wrapper .step-selector [data-category]')[${i}].click()`);
      await sleep(400);
      const r = (await evaluate(MEASURE)).filter((g) => g.inTabs);
      if (!r.length) lines.push(`--   ${W} ${p} [${tabs[i]}] no cards (empty collection)`);
      r.forEach((g) => tabWidths.push([tabs[i], ...g.widths]));
      report(p, tabs[i], r);
    }
    // every tab shows cards of the same width
    const all = tabWidths.flatMap(([, ...w]) => w);
    if (all.length && Math.max(...all) - Math.min(...all) > 1) { fails++; lines.push(`FAIL ${W} ${p} tabs have different card widths ${JSON.stringify(tabWidths)}`); }
    else if (all.length) lines.push(`OK   ${W} ${p} all tabs: card width ${all[0]}`);
  } else report(p, '', await evaluate(MEASURE) || []);
  if (!lines.some((l) => l.includes(' ' + p + ' ') || l.includes(' ' + p + ' ['))) { fails++; lines.push(`FAIL ${W} ${p}: no cards found (page did not load?)`); }
}
console.log(`${W}x${H}: ${fails ? fails + ' FAILED' : 'all passed'}`);
lines.forEach((l) => console.log('  ' + l));
ws.close(); chrome.kill(); process.exit(fails ? 1 : 0);
