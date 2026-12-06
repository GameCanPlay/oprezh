// Böngészős végigpróba a ZH-szimulációhoz (feature/zh2-generator): 2. rész generált feladatokkal be- és
// kikapcsolva, valódi/generált jelölés, időzítő (page.clock), részpontozás, kiértékelés, teljes ZH a
// 8 pontos kapuval (alatta és felette), sötét/világos téma, 375/1280 px, túlcsordulás és ragadós sáv.
// Használat: node tests/e2e/zh2-test.mjs <docs> <shots> [port]
// A docs/ mappát /oprezh/ alatt szolgálja ki ugyanebben a folyamatban (alapból a 4310-es porton).
// A helyes válaszokat a webapp motorjával (engine/zh2.js) számolja a panel data-seed-jéből.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = process.argv[2];
const shots = process.argv[3];
const PORT = Number(process.env.E2E_PORT || 4310);
if (!root || !shots) {
  console.error('Használat: node zh2-test.mjs <docs mappa> <képernyőkép-mappa> [port]');
  process.exit(2);
}
await mkdir(shots, { recursive: true });
const webapp = resolve(root, '..', 'webapp');
const json = async (p) => JSON.parse(await readFile(join(webapp, p), 'utf8'));
const DATA = {
  samples: await json('src/data/samples.json'),
  fsBank: await json('src/data/feladatsor.json'),
  tfBank: await json('src/data/questions.json'),
  fsSources: await json('scripts/sources/feladatsor_questions.json'),
};
const zh2 = await import(pathToFileURL(join(webapp, 'src/engine/zh2.js')).href);
const tfAnswer = new Map(DATA.tfBank.map((q) => [q.statement.trim(), q.answer]));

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
});
await new Promise((ok, bad) => server.once('error', bad).listen(PORT, ok));

const browser = await chromium.launch();
const errors = [];
let passed = 0;
let failed = 0;
const assert = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'HIBA'} ${msg}`);
  if (cond) passed++; else failed++;
};
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function newPage({ width = 1280, height = 900, theme = 'dark' } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.addInitScript((t) => localStorage.setItem('oprezh-theme', t), theme);
  await page.clock.install();
  await page.goto(BASE);
  return page;
}

async function startZh(page, { full = false, generated = true } = {}) {
  if (!(await page.$('.zh-setup'))) {
    await page.click('.card >> text=ZH-szimuláció');
    await page.waitForSelector('.zh-setup');
  }
  await page.check(`input[name=zh-mode][value=${full ? 'full' : 'part2'}]`);
  await page.setChecked('.zh-generated-toggle', generated);
  await page.click('button:has-text("ZH indítása")');
  await page.waitForSelector(full ? '.zh-part1' : '.zh-part2');
  const seed = Number(await page.getAttribute('[data-seed]', 'data-seed'));
  return seed;
}
const examFor = (seed, generated) => zh2.buildExam(DATA, { seed, generated });
const newZh = async (page) => {
  await page.click('button:has-text("Új ZH")');
  await page.waitForSelector('.zh-setup');
};

// ---- 1. Generálás be és ki, jelölés ----
{
  const page = await newPage();
  for (const generated of [false, true]) {
    for (let run = 1; run <= 4; run++) {
      const seed = await startZh(page, { generated });
      const exam = examFor(seed, generated);
      const items = await page.$$eval('.zh-item', (els) => els.map((e) => ({
        key: e.dataset.key, origin: e.dataset.origin, kind: e.dataset.kind,
        badge: e.querySelector('.zh-origin')?.textContent ?? '',
      })));
      const tag = `generálás ${generated ? 'be' : 'ki'} #${run} (seed ${seed}, ${exam.template.label})`;
      assert(items.length === exam.items.length && items.every((it, i) => it.key === exam.items[i].key),
        `${tag}: a nézet ${items.length} feladata egyezik a motor összeállításával`);
      const gen = items.filter((it) => it.origin === 'generated');
      if (generated) assert(gen.length > 0, `${tag}: van generált feladat (${gen.length} db)`);
      else assert(gen.length === 0, `${tag}: nincs generált feladat`);
      assert(items.every((it) => it.badge), `${tag}: minden feladatnak van eredet-jelvénye`);
      const realOk = items.filter((it) => it.origin === 'real').every((it) => /Valódi ZH-feladat · \d{4} .*\d+\. kérdés/.test(it.badge));
      assert(realOk, `${tag}: a valódi feladatok jelvényén év és kérdésszám`);
      assert(gen.every((it) => it.badge === 'Generált feladat'), `${tag}: a generált feladatok jelvénye „Generált feladat”`);
      const shown = await page.$$eval('.zh-item', (els) => els.map((e) => e.textContent).join('\n'));
      const leaks = exam.items.filter((it) => it.kind === 'calc' && it.origin === 'real')
        .flatMap((it) => [it.task.moodleStatus, it.task.note].filter(Boolean))
        .filter((t) => shown.includes(t));
      const entries = await page.$$('.zh-item .moodle-entries');
      assert(!leaks.length && !entries.length && !/Moodle/.test(shown.replace(/a Moodle nem mutatta/g, '')),
        `${tag}: a Moodle-adatok kitöltés közben nem látszanak`);
      await page.click('.quiz-bar button:has-text("Beadás")');
      await page.waitForSelector('.zh-result');
      await newZh(page);
    }
  }
  await page.close();
}

// ---- 2. Időzítő és üres beadás ----
{
  const page = await newPage();
  await startZh(page, { generated: true });
  const t0 = (await page.textContent('.quiz-bar .timer')).trim();
  assert(t0.includes('30:00'), `2. rész időzítő induláskor: ${t0}`);
  await page.clock.fastForward('10:00');
  await page.waitForTimeout(400);
  const t1 = (await page.textContent('.quiz-bar .timer')).trim();
  assert(t1.includes('20:00') || t1.includes('19:59'), `10 perc múlva: ${t1}`);
  assert(!(await page.$('.zh-result')), 'még nincs kiértékelés');
  await page.clock.fastForward('20:01');
  await page.waitForSelector('.zh-result', { timeout: 5000 }).catch(() => {});
  assert(!!(await page.$('.zh-result')), 'lejáratkor automatikus beadás és kiértékelés');
  const st = await page.$$eval('.zh-item', (els) => els.map((e) => [e.dataset.status, Number(e.dataset.earned)]));
  assert(st.every(([s, e]) => s === 'nincs-valasz' && e === 0), `üres beadás: minden feladat „nincs-valasz”, 0 pont (${st.length} db)`);
  const banner = (await page.textContent('.zh-part2-banner .result-score')).trim();
  assert(/^2\. rész: 0,00 \//.test(banner), `üres beadás összpontja: ${banner}`);
  await page.close();
}

// ---- 3. Részpontozás és mezőnkénti kiértékelés ----
async function partialFs(page, exam) {
  const it = exam.items.find((x) => x.kind === 'fs' && ['legordulo', 'kitoltos'].includes(x.q.type) && x.q.blanks.length >= 2);
  if (!it) return null;
  const sel = `.zh-item[data-key="${it.key}"] [data-slot="0"]`;
  if (it.q.type === 'legordulo') await page.selectOption(sel, it.q.blanks[0].answer);
  else await page.fill(sel, it.q.blanks[0].answer);
  return it;
}
async function partialCalc(page, exam) {
  const it = exam.items.find((x) => x.kind === 'calc' && ['laptabla', 'deadlock', 'paging'].includes(x.practice));
  if (!it) return null;
  const [{ q, expected }] = zh2.calcExpected(it);
  const box = `.zh-item[data-key="${it.key}"] .question-block[data-qid="${q.id}"]`;
  if (it.practice === 'laptabla') await page.selectOption(`${box} select`, String(expected));
  else if (it.practice === 'deadlock') {
    const first = Object.keys(expected)[0];
    await page.selectOption(`${box} select >> nth=0`, expected[first]);
  } else {
    const from = q.prefilled ?? 0;
    await page.selectOption(`${box} select >> nth=0`, expected[from]);
  }
  const g = zh2.gradeItem(it, { [q.id]: it.practice === 'laptabla' ? String(expected)
    : it.practice === 'deadlock' ? { [Object.keys(expected)[0]]: expected[Object.keys(expected)[0]] }
    : Object.assign([], { [q.prefilled ?? 0]: expected[q.prefilled ?? 0] }) });
  return { it, want: g.earned };
}
{
  const page = await newPage();
  let fsDone = false;
  let calcDone = false;
  for (let attempt = 0; attempt < 12 && !(fsDone && calcDone); attempt++) {
    const seed = await startZh(page, { generated: attempt % 2 === 0 });
    const exam = examFor(seed, attempt % 2 === 0);
    const f = fsDone ? null : await partialFs(page, exam);
    const c = calcDone ? null : await partialCalc(page, exam);
    const answered = (await page.textContent('.quiz-bar')).match(/Megválaszolva: (\d+)/)[1];
    await page.click('.quiz-bar button:has-text("Beadás")');
    await page.waitForSelector('.zh-result');
    if (f) {
      const el = page.locator(`.zh-item[data-key="${f.key}"]`);
      const st = await el.getAttribute('data-status');
      const earned = Number(await el.getAttribute('data-earned'));
      const want = Math.round((f.q.points / f.q.blanks.length) * 100) / 100;
      assert(st === 'reszben' && (await el.getAttribute('class')).includes('fs-reszben') && earned === want,
        `részpont (${f.q.type}, ${f.q.blanks.length} hely, 1 jó): ${st}, ${earned} pont (várt: ${want})`);
      fsDone = true;
    }
    if (c) {
      const el = page.locator(`.zh-item[data-key="${c.it.key}"]`);
      const st = await el.getAttribute('data-status');
      const earned = Number(await el.getAttribute('data-earned'));
      assert(st === 'reszben' && earned === c.want,
        `számolós részpont (${c.it.practice}, ${c.it.origin}, 1 jó mező): ${st}, ${earned} pont (várt: pont × jó/összes = ${c.want})`);
      const disabled = await el.locator('fieldset.zh-fieldset').evaluate((f) => f.disabled);
      const okMarks = await el.locator('.field-ok, td.is-ok, .field-cell.is-ok').count();
      const skipMarks = await el.locator('.field-skip').count();
      // Sorozatnál (lapcsere „Betöltés” sora) a kitöltetlen elem hibának számít, nem „nincs megadva”-nak.
      const badMarks = await el.locator('.field-bad, td.is-bad, .field-cell.is-bad').count();
      assert(disabled && okMarks > 0 && skipMarks + badMarks > 0, `számolós kiértékelés: a bevitel letiltva, mezőnkénti ✓ (${okMarks}) és ✗ / „nincs megadva” (${badMarks} / ${skipMarks})`);
      const answers = await el.locator('.zh-calc-answers .review-answer').count();
      assert(answers === c.it.questions.length, `számolós kiértékelés: kérdésenként a helyes válasz (${answers})`);
      calcDone = true;
    }
    if (f || c) assert(Number(answered) >= (f ? 1 : 0) + (c ? 1 : 0), `a sáv számlálója a kitöltött feladatokat mutatja (${answered})`);
    const others = await page.$$eval('.zh-item', (els) => els.filter((e) => e.dataset.status === 'nincs-valasz').length);
    assert(others >= exam.items.length - 2, `a ki nem töltött feladatok „nincs-valasz” státuszúak (${others})`);
    await newZh(page);
  }
  assert(fsDone && calcDone, 'a részpontozás-próbához volt megfelelő feladat');
  await page.close();
}

// ---- 4. Teljes ZH ----
async function answerPart1(page, nCorrect, nWrong) {
  const qs = await page.$$eval('.zh-part1 .quiz-q', (els) => els.map((e) => e.querySelector('.quiz-statement').textContent.trim()));
  assert(qs.length === 15, `1. rész: 15 kérdés (${qs.length})`);
  for (let i = 0; i < nCorrect + nWrong; i++) {
    const ans = tfAnswer.get(qs[i]);
    const click = i < nCorrect ? ans : !ans;
    await page.locator('.zh-part1 .quiz-q').nth(i).locator(`button.tf:has-text("${click ? 'IGAZ' : 'HAMIS'}")`).click();
  }
}
{
  const page = await newPage({ width: 1280 });
  // (a) üres 1. rész
  await startZh(page, { full: true });
  const t0 = (await page.textContent('.zh-part1 .timer')).trim();
  assert(t0.includes('10:00'), `1. rész időzítő induláskor: ${t0}`);
  await page.click('.zh-part1 .quiz-bar button:has-text("Beadás")');
  await page.waitForSelector('.zh-part1-result');
  let txt = await page.textContent('.zh-part1-result');
  assert(!(await page.$('.zh-start-part2')) && txt.includes('Nem felelt meg') && txt.includes('0.0 / 15'),
    'teljes ZH, üres 1. rész: 0 pont, nincs „2. rész indítása”, „Nem felelt meg”');
  await page.screenshot({ path: `${shots}/zh2-full-kapu-alatt.png`, fullPage: true });
  await newZh(page);

  // (a2) 7 jó + 1 rossz = 6,5 → kerekítve 7 → nem kezdhető el
  await startZh(page, { full: true });
  await answerPart1(page, 7, 1);
  await page.click('.zh-part1 .quiz-bar button:has-text("Beadás")');
  await page.waitForSelector('.zh-part1-result');
  txt = await page.textContent('.zh-part1-result');
  assert(!(await page.$('.zh-start-part2')) && txt.includes('6.5 / 15') && txt.includes('kerekítve 7'),
    '1. rész 6,5 pont (kerekítve 7): a 2. rész nem kezdhető el');
  await newZh(page);

  // (a3) 8 jó + 1 rossz = 7,5 → kerekítve 8 → elkezdhető, de a megfelelt szint már nem érhető el
  await startZh(page, { full: true });
  await answerPart1(page, 8, 1);
  await page.click('.zh-part1 .quiz-bar button:has-text("Beadás")');
  await page.waitForSelector('.zh-part1-result');
  txt = await page.textContent('.zh-part1-result');
  assert(!!(await page.$('.zh-start-part2')) && txt.includes('7.5 / 15') && !!(await page.$('.zh-warn')),
    '1. rész 7,5 pont (kerekítve 8): „2. rész indítása” és figyelmeztetés a 60%-ról');
  await newZh(page);

  // (b) hibátlan 1. rész → 2. rész → összesítő
  await startZh(page, { full: true });
  await answerPart1(page, 15, 0);
  await page.click('.zh-part1 .quiz-bar button:has-text("Beadás")');
  await page.waitForSelector('.zh-start-part2');
  assert(!(await page.$('.zh-warn')), '1. rész 15 pont: nincs figyelmeztetés');
  await page.click('.zh-start-part2');
  await page.waitForSelector('.zh-part2');
  const t2 = (await page.textContent('.zh-part2 .timer')).trim();
  assert(t2.includes('30:00'), `teljes ZH 2. rész időzítő: ${t2}`);
  await page.click('.zh-part2 .quiz-bar button:has-text("Beadás")');
  await page.waitForSelector('.zh-summary');
  const rows = await page.$$eval('.zh-summary tr', (trs) => trs.map((tr) => tr.textContent));
  const p1row = await page.textContent('.zh-summary [data-row=part1]');
  const totrow = await page.textContent('.zh-summary [data-row=total]');
  const fin = await page.textContent('.zh-final');
  assert(rows.length === 3 && p1row.includes('✓') && p1row.includes('60%') && totrow.includes('40%') && totrow.includes('✗') && fin.includes('Nem felelt meg'),
    `összesítő: 1. rész ✓ 60%, összesen ✗ 40% (15 pont < 40%), „Nem felelt meg” (${rows.map((r) => r.replace(/\s+/g, ' ')).join(' | ')})`);
  await page.screenshot({ path: `${shots}/zh2-full-osszesito.png`, fullPage: false });
  await newZh(page);

  // (c) az 1. rész 10 perces időzítője lejár
  await startZh(page, { full: true });
  await answerPart1(page, 9, 0);
  await page.clock.fastForward('10:01');
  await page.waitForSelector('.zh-part1-result', { timeout: 5000 }).catch(() => {});
  txt = (await page.$('.zh-part1-result')) ? await page.textContent('.zh-part1-result') : '';
  assert(txt.includes('9.0 / 15') && !!(await page.$('.zh-start-part2')), '1. rész lejáratkor automatikus beadás (9 pont, továbbenged)');
  await page.close();
}

// ---- 5. Téma, szélesség, túlcsordulás, ragadós sáv ----
for (const theme of ['dark', 'light']) {
  for (const width of [375, 1280]) {
    const tag = `${theme} ${width}px`;
    const page = await newPage({ width, height: 800, theme });
    const attr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    assert((theme === 'light') === (attr === 'light'), `${tag}: téma beállítva`);
    await page.click('.card >> text=ZH-szimuláció');
    await page.waitForSelector('.zh-setup');
    assert(await noOverflow(page), `${tag}: beállítás, nincs vízszintes túlcsordulás`);
    for (let run = 1; run <= 3; run++) {
      const seed = await startZh(page, { generated: run !== 2 });
      const exam = examFor(seed, run !== 2);
      await partialCalc(page, exam);
      await partialFs(page, exam);
      assert(await noOverflow(page), `${tag} #${run} (${exam.template.label}): kitöltés, nincs vízszintes túlcsordulás`);
      if (run === 1) {
        await page.screenshot({ path: `${shots}/zh2-${theme}-${width}-kitoltes.png`, fullPage: true });
        await page.mouse.wheel(0, 2500);
        await page.waitForTimeout(300);
        const r = await page.evaluate(() => ({
          top: document.querySelector('.topbar').getBoundingClientRect().bottom,
          bar: document.querySelector('.quiz-bar').getBoundingClientRect().top,
          y: window.scrollY,
        }));
        assert(r.y > 0 && r.bar >= r.top - 1, `${tag}: görgetés után a ZH-sáv a fejléc alatt (${Math.round(r.bar)} ≥ ${Math.round(r.top)})`);
      }
      await page.click('.quiz-bar button:has-text("Beadás")');
      await page.waitForSelector('.zh-result');
      assert(await noOverflow(page), `${tag} #${run}: kiértékelés, nincs vízszintes túlcsordulás`);
      if (run === 1) await page.screenshot({ path: `${shots}/zh2-${theme}-${width}-kiertekeles.png`, fullPage: true });
      await newZh(page);
    }
    await page.close();
  }
}

await browser.close();
server.close();
for (const e of errors) console.log(`HIBA ${e}`);
console.log(`\n${passed} OK, ${failed} HIBA, ${errors.length} konzol-/oldalhiba.`);
process.exit(failed || errors.length ? 1 : 0);
