// Ellenőrzi, hogy görgetés közben a teszt „Beadás” sávja a ragadós fejléc alatt marad.
// Használat: node sticky-test.mjs <docs>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.E2E_PORT || 4176);

const root = process.argv[2];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/oprezh/, '');
  if (p.endsWith('/')) p += 'index.html';
  try { const d = await readFile(normalize(join(root, p))); res.writeHead(200, { 'content-type': mime[extname(p)] || 'application/octet-stream' }); res.end(d); }
  catch { res.writeHead(404).end(); }
}).listen(PORT);

const browser = await chromium.launch();
let bad = 0;
for (const [tag, viewport] of [['mobil-375', { width: 375, height: 760 }], ['tablet-700', { width: 700, height: 900 }], ['desktop', { width: 1280, height: 900 }]]) {
  for (const view of ['Igaz-hamis teszt', 'Feladatsor']) {
    const page = await browser.newPage({ viewport });
    await page.goto(`http://localhost:${PORT}/oprezh/`);
    await page.click(`.card >> text=${view === 'Feladatsor' ? 'Feladatsor-gyakorló' : view}`);
    await page.click(view === 'Feladatsor' ? 'button:has-text("indítása")' : 'text=Teszt indítása');
    await page.waitForSelector('.quiz-bar');
    await page.mouse.wheel(0, 2500);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const top = document.querySelector('.topbar').getBoundingClientRect();
      const bar = document.querySelector('.quiz-bar').getBoundingClientRect();
      return { topBottom: Math.round(top.bottom), barTop: Math.round(bar.top), scrolled: window.scrollY };
    });
    const ok = r.scrolled > 0 && Math.abs(r.barTop - r.topBottom) <= 1;
    if (!ok) bad++;
    console.log(`${ok ? 'OK  ' : 'HIBA'} ${tag} ${view}: fejléc alja ${r.topBottom}px, sáv teteje ${r.barTop}px (görgetve ${r.scrolled}px)`);
    await page.close();
  }
}
await browser.close();
server.close();
console.log(bad ? `${bad} HIBA` : 'Nincs hiba.');
process.exit(bad ? 1 : 0);
