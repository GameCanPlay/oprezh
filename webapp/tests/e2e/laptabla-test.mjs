// Böngészős végigpróba a Laptábla gyakorlóhoz: generált feladat „Kész megoldás” és „Oldd meg magad”
// módban (helyes és hibás bevitellel), a három ZH-minta mindkét módban (Moodle-sorokkal), valamint a
// Feladatsor-gyakorló táblás ábrái (fq-031, fq-033, fq-041); sötét/világos téma, 1280/375 px.
// Használat: node tests/e2e/laptabla-test.mjs <docs> <shots>
// A docs/ mappát /oprezh/ alatt szolgálja ki ugyanebben a folyamatban; a helyes válaszokat a docs
// melletti webapp/src/engine motorja számolja ugyanazzal a seeddel. Hibás állítás, konzolhiba vagy
// pageerror esetén 1-es kilépési kóddal ér véget.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = process.argv[2];
const shots = process.argv[3];
if (!root || !shots) {
  console.error('Használat: node laptabla-test.mjs <docs mappa> <képernyőkép-mappa>');
  process.exit(2);
}
await mkdir(shots, { recursive: true });
const webapp = join(dirname(normalize(root)), 'webapp');
const { generateTask } = await import(pathToFileURL(join(webapp, 'src/engine/laptabla.js')).href);
const { answerFor, formatValue, LAPTABLA_LABELS } = await import(pathToFileURL(join(webapp, 'src/engine/answers.js')).href);
const SAMPLES = JSON.parse(readFileSync(join(webapp, 'src/data/samples.json'), 'utf8')).laptabla;

const PORT = Number(process.env.E2E_PORT || 4178);
const BASE = `http://localhost:${PORT}/oprezh/`;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (!p.startsWith('/oprezh/')) { res.writeHead(404).end(); return; }
  p = p.slice('/oprezh'.length);
  if (p.endsWith('/')) p += 'index.html';
  try {
    const data = await readFile(normalize(join(root, p)));
    res.writeHead(200, { 'content-type': mime[extname(p)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404).end('nf'); }
}).listen(PORT);

const browser = await chromium.launch();
const errors = [];
let passed = 0;
let failed = 0;
const assert = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'HIBA'} ${msg}`);
  if (cond) passed++; else failed++;
};
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const score = async (page) => (await page.textContent('.practice .result-score')).trim();
const isObj = (v) => v && typeof v === 'object';
const fieldCount = (task) => task.questions.reduce((n, q) => {
  const exp = answerFor('laptabla', task, q);
  return n + (isObj(exp) ? Object.keys(exp).length : 1);
}, 0);
const formatAnswer = (v) => (isObj(v)
  ? Object.entries(v).map(([k, x]) => `${LAPTABLA_LABELS[k] ?? k}: ${formatValue(x)}`).join(', ')
  : formatValue(v));
const solveBtn = (page) => page.getByRole('button', { name: 'Megoldás', exact: true });

async function fillCorrect(page, task) {
  for (const q of task.questions) {
    const block = page.locator(`.question-block[data-qid="${q.id}"]`);
    const exp = answerFor('laptabla', task, q);
    if (isObj(exp)) {
      for (const [k, v] of Object.entries(exp)) {
        const el = block.locator(`[data-field="${k}"]`);
        if (k === 'device') await el.selectOption(String(v)); else await el.fill(String(v));
      }
    } else {
      const el = block.locator('[data-field="all"]');
      if (typeof exp === 'boolean') await el.selectOption(exp ? 'Igen' : 'Nem');
      else if (q.choices) await el.selectOption(exp);
      else await el.fill(String(exp));
    }
  }
}

async function home(page, tag) {
  const n = await page.locator('.card h3', { hasText: /^Laptábla$/ }).count();
  assert(n === 1, `${tag} kezdőlap: Laptábla-kártya (${n})`);
  assert(await noOverflow(page), `${tag} kezdőlap: nincs vízszintes túlcsordulás`);
}

async function generated(page, tag) {
  await page.locator('nav .nav-btn', { hasText: /^Laptábla$/ }).click();
  const seed = Number(await page.getAttribute('.panel[data-seed]', 'data-seed'));
  assert(Number.isInteger(seed) && seed > 0, `${tag} generált feladat: seed ${seed}`);
  const task = generateTask(seed);
  const rows = await page.locator('.pt-figure .pt-pages tbody tr').count();
  const frows = await page.locator('.pt-figure .pt-frames tbody tr').count();
  assert(rows === task.figure.pages.length && frows === task.figure.frames.length,
    `${tag} generált ábra: ${rows} lap, ${frows} keret (motor: ${task.figure.pages.length}, ${task.figure.frames.length})`);
  assert((await page.locator('.pt-vaddr').count()) === (task.figure.vaddr ? 1 : 0), `${tag} generált ábra: virtuális cím ${task.figure.vaddr ? 'van' : 'nincs'}`);

  // Kész megoldás
  await solveBtn(page).click();
  const shown = await page.$$eval('.review-answer', (e) => e.map((x) => x.textContent.trim()));
  const want = task.questions.map((q) => formatAnswer(answerFor('laptabla', task, q)));
  assert(JSON.stringify(shown) === JSON.stringify(want), `${tag} kész megoldás: ${shown.length} válasz egyezik a motoréval`);
  const expl = await page.locator('.lt-explain').count();
  const hl = await page.locator('.pt-figure tr.pt-hl').count();
  assert(expl === task.questions.length && hl > 0, `${tag} kész megoldás: ${expl} indoklás, ${hl} kiemelt sor`);
  await page.screenshot({ path: `${shots}/laptabla-${tag}-1-generalt-kesz.png`, fullPage: true });
  assert(await noOverflow(page), `${tag} kész megoldás: nincs vízszintes túlcsordulás`);

  // Oldd meg magad — helyes bevitel
  await page.click('.mode-toggle >> text=Oldd meg magad');
  const n = fieldCount(task);
  await fillCorrect(page, task);
  await page.click('button >> text=Ellenőrzés');
  const s1 = await score(page);
  const oks = await page.locator('.practice .field-ok').count();
  assert(s1 === `${n} / ${n} mező helyes` && oks === n, `${tag} helyes bevitel → ${s1}, ✓ ${oks}`);
  await page.screenshot({ path: `${shots}/laptabla-${tag}-2-generalt-helyes.png`, fullPage: true });

  // Hibás bevitel: az első (legördülős) kérdés és a diszk-blokk szám rossz.
  const q0 = task.questions[0];
  const exp0 = answerFor('laptabla', task, q0);
  await page.locator(`.question-block[data-qid="${q0.id}"] [data-field="all"]`).selectOption(q0.choices.find((c) => c !== exp0));
  const qd = task.questions.find((q) => q.type === 'diskLocation');
  const expd = answerFor('laptabla', task, qd);
  await page.locator(`.question-block[data-qid="${qd.id}"] [data-field="block"]`).fill(String(expd.block + 1));
  await page.click('button >> text=Ellenőrzés');
  const s2 = await score(page);
  const bad0 = (await page.locator(`.question-block[data-qid="${q0.id}"] .field-bad`).textContent())?.trim() ?? '';
  const badd = (await page.locator(`.question-block[data-qid="${qd.id}"] .field-bad`).textContent())?.trim() ?? '';
  assert(s2 === `${n - 2} / ${n} mező helyes`, `${tag} hibás bevitel → ${s2}`);
  assert(bad0.includes('✗') && bad0.includes(`helyes: ${exp0}`) && badd.includes(`helyes: ${expd.block}`),
    `${tag} hibás mezők: '${bad0}', '${badd}'`);
  assert((await page.locator('.practice .field-cell.is-bad').count()) === 2, `${tag} pontosan 2 piros mező`);
  await page.click('button >> text=Megoldás megmutatása');
  assert((await page.locator('.review-item').count()) === task.questions.length, `${tag} megoldás megmutatva`);
  await page.screenshot({ path: `${shots}/laptabla-${tag}-3-generalt-hibas.png`, fullPage: true });
  assert(await noOverflow(page), `${tag} oldd meg magad: nincs vízszintes túlcsordulás`);

  // Új feladat
  await page.click('button >> text=Új feladat');
  const seed2 = Number(await page.getAttribute('.panel[data-seed]', 'data-seed'));
  const rows2 = await page.locator('.pt-figure .pt-pages tbody tr').count();
  assert(Number.isInteger(seed2) && rows2 === generateTask(seed2).figure.pages.length && (await page.locator('.practice .result-score').count()) === 0,
    `${tag} új feladat: seed ${seed2}, ${rows2} lap, ellenőrzés törölve`);
}

async function zhSamples(page, tag) {
  for (const s of SAMPLES) {
    await page.click('.mode-toggle >> text=Kész megoldás');
    await page.selectOption('.sample-picker select', s.id);
    assert((await page.locator('.panel[data-seed]').count()) === 0, `${tag} ${s.id}: mintánál nincs seed`);
    const tables = await page.locator('.pt-figure table.pt-table').count();
    assert(tables === 2, `${tag} ${s.id}: két tábla az ábrán (${tables})`);
    await solveBtn(page).click();
    const shown = await page.$$eval('.review-answer', (e) => e.map((x) => x.textContent.trim()));
    const want = s.questions.map((q) => formatAnswer(answerFor('laptabla', s, q)));
    const moodle = await page.locator('.moodle-entries').count();
    const entries = await page.locator('.moodle-entry').count();
    const mism = await page.locator('.moodle-entry.mismatch').count();
    const wantEntries = s.questions.reduce((k, q) => k + (q.moodle || []).length, 0);
    assert(JSON.stringify(shown) === JSON.stringify(want) && moodle === s.questions.length && entries === wantEntries && mism === 0,
      `${tag} ${s.id} kész megoldás: ${JSON.stringify(shown)}, Moodle-sor ${moodle}, bejegyzés ${entries}, eltérés ${mism}`);
    if (s.id === '2025-zh-7') {
      const txt = await page.locator('.review-item[data-qid="loc-5"] .moodle-entries').textContent();
      assert(txt.includes('még sehol ✗') && txt.includes('2023 pót ZH'), `${tag} ${s.id}: a 2023-as ✗ „még sehol” látszik`);
    }
    await page.screenshot({ path: `${shots}/laptabla-${tag}-4-${s.id}-kesz.png`, fullPage: true });

    await page.click('.mode-toggle >> text=Oldd meg magad');
    await fillCorrect(page, s);
    await page.click('button >> text=Ellenőrzés');
    const n = fieldCount(s);
    const sc = await score(page);
    assert(sc === `${n} / ${n} mező helyes`, `${tag} ${s.id} oldd meg magad: ${sc}`);
    assert(await noOverflow(page), `${tag} ${s.id}: nincs vízszintes túlcsordulás`);
  }
  await page.selectOption('.sample-picker select', '');
  assert((await page.locator('.panel[data-seed]').count()) === 1, `${tag} vissza a generált feladatra (van seed)`);
}

async function feladatsor(page, tag) {
  await page.locator('nav .nav-btn', { hasText: /^Feladatsor$/ }).click();
  await page.waitForSelector('text=Gyakorlás indítása');
  await page.locator('.setup .chip', { hasText: /^Memóriakezelés$/ }).click();
  await page.locator('.setup .chip', { hasText: /^Legördülős$/ }).click();
  await page.fill('#fs-count', '200');
  await page.click('text=Gyakorlás indítása');
  await page.waitForSelector('.fs-q');
  for (const id of ['fq-031', 'fq-033', 'fq-041']) {
    const q = page.locator(`.fs-q[data-qid="${id}"]`);
    const present = await q.count();
    const t = present ? await q.locator('.pt-figure table.pt-table').count() : 0;
    const txt = present ? await q.locator('.fs-figure').count() : -1;
    assert(present === 1 && t === 2 && txt === 0, `${tag} feladatsor ${id}: ${t} tábla, szöveges ábra ${txt}`);
  }
  await page.locator('.fs-q[data-qid="fq-031"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/laptabla-${tag}-5-feladatsor.png` });
  assert(await noOverflow(page), `${tag} feladatsor: nincs vízszintes túlcsordulás`);
}

async function run(viewport, theme) {
  const tag = `${theme}-${viewport.width}`;
  const page = await browser.newPage({ viewport });
  await page.addInitScript((t) => localStorage.setItem('oprezh-theme', t), theme);
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
  await page.goto(BASE);
  const applied = await page.evaluate(() => document.documentElement.dataset.theme || 'dark');
  assert(applied === theme, `${tag}: téma alkalmazva (${applied})`);
  for (const step of [home, generated, zhSamples, feladatsor]) {
    try { await step(page, tag); } catch (e) { assert(false, `${tag} ${step.name}: kivétel: ${e.message.split('\n')[0]}`); }
  }
  await page.close();
}

try {
  for (const theme of ['dark', 'light']) {
    await run({ width: 1280, height: 900 }, theme);
    await run({ width: 375, height: 812 }, theme);
  }
} finally {
  console.log(errors.length ? `KONZOLHIBÁK:\n${errors.join('\n')}` : 'Nincs konzolhiba.');
  console.log(`Összesen: ${passed} OK, ${failed} HIBA.`);
  await browser.close();
  server.close();
}
process.exit(failed || errors.length ? 1 : 0);
