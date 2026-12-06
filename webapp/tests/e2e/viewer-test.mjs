// Kiszolgálja a docs/ mappát /oprezh/ alatt, és Chromiummal végigpróbálja a tananyag-nézegetőt.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.E2E_PORT || 4173);

const root = process.argv[2];
const shots = process.argv[3];
if (!root || !shots) {
  console.error('Használat: node viewer-test.mjs <docs mappa> <képernyőkép-mappa>');
  process.exit(2);
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.pfb': 'application/octet-stream' };

const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (!p.startsWith('/oprezh/')) { res.writeHead(404).end(); return; }
  p = p.slice('/oprezh'.length);
  if (p.endsWith('/')) p += 'index.html';
  const full = normalize(join(root, p));
  try {
    const data = await readFile(full);
    res.writeHead(200, { 'content-type': mime[extname(full)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404).end('nf'); }
}).listen(PORT);

const browser = await chromium.launch();
const errors = [];
let failed = 0;
const check = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'HIBA'} ${msg}`);
  if (!cond) failed++;
};
async function run(viewport, tag) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${tag} HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}/oprezh/`);
  if (viewport.width > 900) await page.click('nav >> text=Tananyagok');
  else await page.click('.card >> text=Tananyagok');
  await page.waitForSelector('.pdf-canvas-holder canvas', { timeout: 30000 });
  const pages = await page.textContent('.pdf-toolbar .muted');
  check(/\/\s*107/.test(pages), `${tag}: összefoglaló betöltve (oldalszám: ${pages.trim()})`);
  await page.screenshot({ path: `${shots}/${tag}-1-osszefoglalo.png` });

  // keresés ékezet nélkül
  await page.fill('.pdf-search input', 'laphiba');
  await page.click('.pdf-search button');
  await page.waitForSelector('.pdf-results-head', { timeout: 30000 });
  const found = (await page.textContent('.pdf-results-head span')).trim();
  check(/^\d+ találat \d+ oldalon$/.test(found), `${tag}: keresés „laphiba”: ${found}`);
  await page.click('.pdf-result >> nth=0');
  await page.waitForTimeout(800);
  const target = Number((await page.textContent('.pdf-result >> nth=0 >> strong')).match(/\d+/)[0]);
  const jumped = Number(await page.inputValue('.pdf-page-input'));
  check(jumped === target, `${tag}: ugrás a találatra (${jumped}, várt: ${target})`);
  await page.screenshot({ path: `${shots}/${tag}-2-kereses.png` });

  // dokumentumváltás: memóriakezelés előadás
  if (viewport.width > 900) await page.click('.materials-item >> text=06. Memóriakezelés');
  else await page.selectOption('.materials-select', { label: '06. Memóriakezelés' });
  await page.waitForFunction(() => document.querySelector('.pdf-toolbar .muted')?.textContent.includes('54'), null, { timeout: 30000 });
  await page.waitForSelector('.pdf-canvas-holder canvas', { timeout: 30000 });
  await page.fill('.pdf-page-input', '34');
  await page.press('.pdf-page-input', 'Enter');
  await page.waitForTimeout(1200);
  check((await page.inputValue('.pdf-page-input')) === '34', `${tag}: Memóriakezelés, ugrás a 34. oldalra (${await page.inputValue('.pdf-page-input')})`);
  await page.screenshot({ path: `${shots}/${tag}-3-memoria-34.png` });

  // nagyítás
  await page.click('[aria-label="Nagyítás"]');
  await page.waitForTimeout(1200);
  check((await page.inputValue('.pdf-page-input')) === '34', `${tag}: nagyítás után is a 34. oldal (${await page.inputValue('.pdf-page-input')})`);
  await page.close();
}

try {
  await run({ width: 1366, height: 860 }, 'desktop');
  await run({ width: 390, height: 844 }, 'mobil');
} finally {
  await browser.close();
  server.close();
}
check(errors.length === 0, errors.length ? `konzol- vagy hálózati hibák:\n${errors.join('\n')}` : 'nincs konzol- vagy hálózati hiba');
console.log(failed ? `${failed} HIBA` : 'Nincs hiba.');
process.exit(failed ? 1 : 0);
