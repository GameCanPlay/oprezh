// A Kérdésbank nézet böngészős próbája. Használat: node qb-test.mjs <docs> <shots>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.E2E_PORT || 4175);

const [root, shots] = process.argv.slice(2);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/oprezh/, '');
  if (p.endsWith('/')) p += 'index.html';
  try { const d = await readFile(normalize(join(root, p))); res.writeHead(200, { 'content-type': mime[extname(p)] || 'application/octet-stream' }); res.end(d); }
  catch { res.writeHead(404).end(); }
}).listen(PORT);

const browser = await chromium.launch();
const errors = [];
let ok = 0;
const check = (cond, msg) => { if (cond) ok++; else errors.push(msg); console.log(`${cond ? 'OK  ' : 'HIBA'} ${msg}`); };

for (const [tag, viewport, theme] of [['desktop-dark', { width: 1280, height: 900 }, 'dark'], ['mobil-light', { width: 375, height: 800 }, 'light']]) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  await page.addInitScript((t) => localStorage.setItem('oprezh-theme', t), theme);
  await page.goto(`http://localhost:${PORT}/oprezh/`);
  await page.click('.card >> text=Kérdésbank');
  const rows = () => page.locator('.qb-item').count();
  check((await rows()) === 336, `${tag}: mind a 336 kérdés látszik (${await rows()})`);
  check((await page.locator('.qb-group').count()) >= 9, `${tag}: témakör-csoportfejlécek`);
  await page.screenshot({ path: `${shots}/qb-${tag}-1.png` });

  await page.fill('.qb-search', 'laphiba');
  const n = await rows();
  check(n > 5 && n < 60, `${tag}: keresés „laphiba” (${n} találat)`);
  await page.fill('.qb-search', 'utemezo'); // ékezet nélkül
  check((await rows()) > 0, `${tag}: ékezet nélküli keresés („utemezo” → ${await rows()})`);
  await page.fill('.qb-search', '');

  await page.click('.qb-seg >> text=Hamis');
  const allNo = await page.locator('.qb-answer.yes').count();
  check(allNo === 0 && (await rows()) > 100, `${tag}: csak hamis szűrés (${await rows()} db, igaz: ${allNo})`);
  await page.click('.qb-seg >> text=Mind');

  await page.check('text=Csak ZH-ban szerepelt');
  check((await rows()) === 159, `${tag}: csak ZH-ban szerepelt (${await rows()})`);
  await page.selectOption('.qb-controls select', 'zh');
  const firstBadge = await page.locator('.qb-item').first().locator('.qb-badge.zh').textContent();
  check(firstBadge.trim() === '4× ZH', `${tag}: ZH-előfordulás szerinti rendezés, első: ${firstBadge.trim()}`);
  await page.screenshot({ path: `${shots}/qb-${tag}-2-zh.png` });

  await page.check('text=Válaszok elrejtése');
  check((await page.locator('.qb-answer.hidden').count()) === (await rows()), `${tag}: a válaszok elrejtve`);
  await page.locator('.qb-answer').first().click();
  check((await page.locator('.qb-answer.hidden').count()) === (await rows()) - 1, `${tag}: egy válasz felfedve kattintásra`);
  await page.screenshot({ path: `${shots}/qb-${tag}-3-rejtett.png` });
  await page.uncheck('text=Válaszok elrejtése');

  await page.locator('.qb-link').first().click();
  check((await page.locator('.qb-item .review-expl').count()) === 1, `${tag}: egy indoklás kibontva`);
  await page.check('text=Minden indoklás kibontva');
  check((await page.locator('.qb-item .review-expl').count()) > 100, `${tag}: minden indoklás kibontva`);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, `${tag}: nincs vízszintes túlcsordulás`);
  await page.close();
}
await browser.close();
server.close();
console.log(errors.length ? `HIBÁK:\n${errors.join('\n')}` : `Összesen: ${ok} OK, 0 HIBA.`);
process.exit(errors.length ? 1 : 0);
