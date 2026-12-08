// A kártyás gyakorló (igaz-hamis kérdések szakaszokban) böngészős próbája.
// Használat: node tests/e2e/flashcards-test.mjs <docs mappa> [képernyőkép-mappa]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.E2E_PORT || 4174);
const root = process.argv[2];
if (!root) {
  console.error('Használat: node flashcards-test.mjs <docs mappa>');
  process.exit(2);
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/oprezh/, '');
  if (p.endsWith('/')) p += 'index.html';
  try {
    const d = await readFile(normalize(join(root, p)));
    res.writeHead(200, { 'content-type': mime[extname(p)] || 'application/octet-stream' });
    res.end(d);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT);

const browser = await chromium.launch();
const errors = [];
let failed = 0;
const check = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'HIBA'} ${msg}`);
  if (!cond) failed++;
};

try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(`http://localhost:${PORT}/oprezh/`);
  await page.click('nav >> text=Kártyák');
  const before = (await page.textContent('.fc-progress-head strong')).trim();
  check(before === 'Előrehaladás: 0%', `kezdeti állapot: ${before}`);
  await page.locator('#fc-size').fill('10');
  await page.click('text=Szakasz indítása');
  for (let i = 0; i < 10; i++) {
    const counter = (await page.textContent('.quiz-bar')).trim();
    if (!counter.includes(`${i + 1} / 10`)) check(false, `számláló a ${i + 1}. kártyánál: ${counter}`);
    await page.click('.fc-buttons >> text=IGAZ');
  }
  const score = (await page.textContent('.result-score')).trim();
  check(/\/ 10 eltalálva/.test(score), `eredmény: ${score}`);
  const items = await page.locator('.review-item').count();
  check(items === 10, `összesítő kártyánként (${items})`);
  const okCount = await page.locator('.review-item.ok').count();
  const stat = await page.locator('.fc-card-stat').first().textContent();
  check(/Eddig [01]× eltalálva/.test(stat), `kártyastatisztika: ${stat.trim()}`);
  await page.click('text=Vissza a kártyákhoz');
  await page.reload();
  await page.click('nav >> text=Kártyák');
  const saved = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('oprezh-flashcards-v1'))).length);
  check(saved === 10, `10 kártya eredménye mentve (${saved}), ebből ${okCount} eltalálva`);
  await page.click('text=Eredmények törlése');
  const after = await page.evaluate(() => localStorage.getItem('oprezh-flashcards-v1'));
  check(after === '{}', 'eredmények törölve');
  await page.click('.chips >> text=/^Memória/');
  await page.click('text=Szakasz indítása');
  const topicLabel = (await page.textContent('.fc-card .review-topic')).trim();
  check(topicLabel.startsWith('Memória'), `témakörös szakasz: ${topicLabel}`);
} finally {
  await browser.close();
  server.close();
}
check(errors.length === 0, errors.length ? `oldalhibák: ${errors.join('; ')}` : 'nincs oldalhiba');
console.log(failed ? `${failed} HIBA` : 'Nincs hiba.');
process.exit(failed ? 1 : 0);