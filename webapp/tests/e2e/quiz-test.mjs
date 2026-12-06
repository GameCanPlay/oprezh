// Az igaz-hamis teszt (a ZH 1. része) böngészős próbája.
// Használat: node tests/e2e/quiz-test.mjs <docs mappa> [képernyőkép-mappa]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.E2E_PORT || 4174);
const root = process.argv[2];
if (!root) {
  console.error('Használat: node quiz-test.mjs <docs mappa>');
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
  await page.goto(`http://localhost:${PORT}/oprezh/`);
  const hero = (await page.textContent('.hero .muted')).trim();
  check(/\d+ igaz-hamis/.test(hero), `kezdőlap: „${hero}”`);
  await page.click('nav >> text=Igaz-hamis teszt');
  await page.click('text=Teszt indítása');
  const n = await page.locator('.quiz-q').count();
  check(n === 15, `15 kérdés (${n})`);
  const statements = await page.locator('.quiz-q .quiz-statement').allTextContents();
  check(new Set(statements).size === statements.length, 'nincs ismétlődő állítás');
  for (let i = 0; i < n; i++) await page.locator('.quiz-q').nth(i).locator('.tf >> text=IGAZ').click();
  await page.click('text=Beadás és kiértékelés');
  const score = (await page.textContent('.result-score')).trim();
  check(/\/ 15 pont/.test(score), `eredmény: ${score}`);
  const items = await page.locator('.review-item').count();
  check(items === n, `kiértékelés kérdésenként (${items})`);
} finally {
  await browser.close();
  server.close();
}
check(errors.length === 0, errors.length ? `oldalhibák: ${errors.join('; ')}` : 'nincs oldalhiba');
console.log(failed ? `${failed} HIBA` : 'Nincs hiba.');
process.exit(failed ? 1 : 0);
