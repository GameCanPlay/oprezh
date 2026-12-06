// A feladatsor-gyakorló böngészős ellenőrzése. Kiszolgálja a docs/ mappát /oprezh/ alatt (port 4176),
// és Chromiummal végigpróbálja mind a 6 kérdéstípust helyes, vegyes (részpont) és üres válasszal,
// asztali egérhúzással és mobilon (koppintás + érintéses húzás CDP-vel), sötét és világos témában.
// Futtatás: node tests/e2e/feladatsor-test.mjs <docs>
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { chromium } from 'playwright';

const root = process.argv[2];
const shots = process.argv[3] || 'tests/e2e/screenshots/feladatsor';
const bank = JSON.parse(readFileSync(join(dirname(root), 'webapp/src/data/feladatsor.json'), 'utf8'));
const byId = Object.fromEntries(bank.map((q) => [q.id, q]));
await mkdir(shots, { recursive: true });

const PORT = Number(process.env.E2E_PORT || 4176);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (!p.startsWith('/oprezh/')) { res.writeHead(404).end(); return; }
  p = p.slice('/oprezh'.length);
  if (p.endsWith('/')) p += 'index.html';
  try {
    const d = await readFile(normalize(join(root, p)));
    res.writeHead(200, { 'content-type': mime[extname(p)] || 'application/octet-stream' });
    res.end(d);
  } catch { res.writeHead(404).end(); }
}).listen(PORT);

const TYPE_LABELS = { kitoltos: 'Kitöltős', legordulo: 'Legördülős', behuzos: 'Behúzós',
  feleletvalasztos: 'Feleletválasztós', sorrend: 'Sorrend', kodosszeallitas: 'Kódösszeállítás' };
const TYPES = Object.keys(TYPE_LABELS);
const BLANK_TYPES = new Set(['kitoltos', 'legordulo', 'behuzos', 'kodosszeallitas']);
const r2 = (x) => Math.round(x * 100) / 100;
const fmt = (x) => x.toFixed(2).replace('.', ',');
const stripAcc = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const errors = [];
const fails = [];
const results = [];
function check(cond, msg) {
  if (cond) results.push(`OK   ${msg}`);
  else { results.push(`HIBA ${msg}`); fails.push(msg); }
  console.log(cond ? `OK   ${msg}` : `HIBA ${msg}`);
}

const browser = await chromium.launch();

async function newPage(opts, tag) {
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
  const cdp = await context.newCDPSession(page);
  return { context, page, cdp };
}

async function setTheme(page, theme) {
  const cur = await page.evaluate(() => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'));
  if (cur !== theme) await page.click('.theme-toggle');
  const now = await page.evaluate(() => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'));
  if (now !== theme) fails.push(`téma nem váltott: ${theme}`);
}

async function openPractice(page) {
  await page.goto(`http://localhost:${PORT}/oprezh/`);
  await page.locator('nav .nav-btn', { hasText: /^Feladatsor$/ }).click();
  await page.waitForSelector('text=Gyakorlás indítása');
}

const chip = (page, label) => page.locator('.setup .chip', { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
async function available(page) {
  const t = await page.textContent('.fs-available');
  return Number(t.match(/\d+/)[0]);
}

async function overflowOk(page, where, tag) {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check(sw <= iw, `${tag}: nincs vízszintes túlcsordulás (${where}: ${sw} ≤ ${iw})`);
}

// A helyes válasz és a vegyes kör válasza (az első hely rossz, a többi jó).
function plannedResponse(q, mode) {
  if (BLANK_TYPES.has(q.type)) {
    const resp = q.blanks.map((b, i) => {
      if (q.type === 'kitoltos' && i % 2 === 1) return stripAcc(b.answer).toUpperCase(); // normalizálás próbája
      return b.answer;
    });
    if (mode === 'mixed') {
      const b0 = q.blanks[0];
      const groupAnswers = q.blanks.filter((b) => b.prompt !== undefined && b.prompt === b0.prompt).map((b) => b.answer);
      groupAnswers.push(b0.answer);
      if (q.type === 'kitoltos') resp[0] = 'rossz válasz';
      else if (q.type === 'legordulo') resp[0] = b0.choices.find((c) => !groupAnswers.includes(c)) ?? null;
      else resp[0] = q.options.find((o) => !groupAnswers.includes(o)) ?? null;
    }
    return resp;
  }
  if (q.type === 'feleletvalasztos') return mode === 'mixed' ? q.options.find((o) => o !== q.answer) : q.answer;
  if (q.type === 'sorrend') return mode === 'mixed' ? [q.answer[1], q.answer[0], ...q.answer.slice(2)] : [...q.answer];
}

function expected(q, mode) {
  if (mode === 'empty') return { earned: 0, status: 'nincs-valasz' };
  if (mode === 'correct') return { earned: q.points, status: 'helyes' };
  let good, n;
  if (BLANK_TYPES.has(q.type)) { n = q.blanks.length; good = n - 1; }
  else if (q.type === 'feleletvalasztos') { n = 1; good = 0; }
  else { n = q.answer.length; good = n - 2; }
  const earned = r2((q.points * good) / n);
  return { earned, status: earned === 0 ? 'hibas' : 'reszben' };
}

const stats = { mouseDrag: 0, touchDrag: 0, tap: 0, click: 0, removeTap: 0 };

async function mouseDrag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(from.x + ((to.x - from.x) * k) / 10, from.y + ((to.y - from.y) * k) / 10);
  await page.mouse.up();
}

async function touchDrag(cdp, from, to) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  for (let k = 1; k <= 10; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
      touchPoints: [{ x: from.x + ((to.x - from.x) * k) / 10, y: from.y + ((to.y - from.y) * k) / 10 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

// Egy elem behúzása egy helyre. mode: 'mouse' (asztali) vagy 'touch' (mobil: felváltva húzás és koppintás).
async function placeChip(page, cdp, qEl, q, slotIdx, value, device, counter) {
  const chipEl = qEl.locator('.fs-palette .fs-chip').nth(q.options.indexOf(value));
  const slotEl = qEl.locator(`.fs-slot[data-slot="${slotIdx}"]`);
  await slotEl.scrollIntoViewIfNeeded();
  await chipEl.scrollIntoViewIfNeeded();
  const vh = await page.evaluate(() => window.innerHeight);
  const barBottom = await page.evaluate(() => {
    const b = document.querySelector('.quiz-bar')?.getBoundingClientRect();
    const t = document.querySelector('.topbar')?.getBoundingClientRect();
    return Math.max(b ? b.bottom : 0, t && getComputedStyle(document.querySelector('.topbar')).position === 'sticky' ? t.bottom : 0);
  });
  const cb = await chipEl.boundingBox();
  const sb = await slotEl.boundingBox();
  const visible = (b) => b && b.y > barBottom + 2 && b.y + b.height < vh - 2;
  const wantDrag = device === 'mouse' || counter.n++ % 2 === 0;
  if (wantDrag && visible(cb) && visible(sb)) {
    if (device === 'mouse') { await mouseDrag(page, center(cb), center(sb)); stats.mouseDrag++; }
    else { await touchDrag(cdp, center(cb), center(sb)); stats.touchDrag++; }
  } else if (device === 'mouse') {
    await chipEl.click(); await slotEl.click(); stats.click++;
  } else {
    await chipEl.tap(); await slotEl.tap(); stats.tap++;
  }
  // A CDP-s érintés aszinkron: megvárjuk, amíg a hely felveszi az elemet (legfeljebb 2 s).
  await slotEl.evaluate((el, v) => new Promise((res) => {
    const t0 = Date.now();
    const tick = () => (el.textContent.trim() === v || Date.now() - t0 > 2000 ? res() : requestAnimationFrame(tick));
    tick();
  }), value);
  const txt = (await slotEl.textContent()).trim();
  if (txt !== value) fails.push(`${q.id} ${slotIdx + 1}. hely: '${txt}' ≠ '${value}' (${device})`);
}

async function moveOrder(qEl, target) {
  const start = (await qEl.locator('.fs-order-text').allTextContents()).map((s) => s.trim());
  if (start.join('|') === target.join('|')) { await qEl.locator('.fs-order-accept').click(); return; }
  for (let i = 0; i < target.length; i++) {
    const cur = (await qEl.locator('.fs-order-text').allTextContents()).map((s) => s.trim());
    let j = cur.indexOf(target[i]);
    while (j > i) { await qEl.locator('.fs-order-item').nth(j).locator('.fs-order-btn').first().click(); j--; }
  }
}

async function fillQuestion(page, cdp, q, mode, device, counter) {
  const qEl = page.locator(`.fs-q[data-qid="${q.id}"]`);
  if (mode === 'empty') return;
  const resp = plannedResponse(q, mode);
  const tapOrClick = async (loc) => (device === 'touch' ? loc.tap() : loc.click());
  if (q.type === 'kitoltos') {
    for (let i = 0; i < resp.length; i++) await qEl.locator(`input[data-slot="${i}"]`).fill(resp[i]);
  } else if (q.type === 'legordulo') {
    for (let i = 0; i < resp.length; i++) if (resp[i] !== null) await qEl.locator(`select[data-slot="${i}"]`).selectOption(resp[i]);
  } else if (q.type === 'behuzos' || q.type === 'kodosszeallitas') {
    for (let i = 0; i < resp.length; i++) if (resp[i] !== null) await placeChip(page, cdp, qEl, q, i, resp[i], device, counter);
  } else if (q.type === 'feleletvalasztos') {
    await tapOrClick(qEl.locator('.fs-option').nth(q.options.indexOf(resp)));
  } else if (q.type === 'sorrend') {
    await moveOrder(qEl, resp);
    const now = (await qEl.locator('.fs-order-text').allTextContents()).map((s) => s.trim());
    if (now.join('|') !== resp.join('|')) fails.push(`${q.id} sorrend: ${now.join(', ')}`);
  }
}

async function startRound(page, { types = [], count = 200 } = {}) {
  await openPractice(page);
  for (const t of types) await chip(page, TYPE_LABELS[t]).click();
  await page.fill('#fs-count', String(count));
  const avail = await available(page);
  await page.click('text=Gyakorlás indítása');
  await page.waitForSelector('.fs-q');
  const ids = await page.locator('.fs-q').evaluateAll((els) => els.map((e) => e.dataset.qid));
  return { ids, avail };
}

async function submitAndCheck(page, ids, mode, tag) {
  check((await page.locator('.fs-uncertain-tag, .fs-uncertain').count()) === 0, `${tag}: válaszadás közben nincs bizonytalanság-jelölés`);
  await page.click('text=Beadás és kiértékelés');
  await page.waitForSelector('.result-score');
  let sum = 0, max = 0, bad = [];
  for (const id of ids) {
    const q = byId[id];
    const exp = expected(q, mode);
    sum += exp.earned; max += q.points;
    const item = page.locator(`.review-item[data-qid="${id}"]`);
    const status = await item.getAttribute('data-status');
    const verdict = (await item.locator('.review-verdict').textContent()).trim();
    if (status !== exp.status || !verdict.includes(`${fmt(exp.earned)}/${fmt(q.points)} pont`)) bad.push(`${id}: ${status} '${verdict}', várt ${exp.status} ${fmt(exp.earned)}`);
  }
  const pct = max ? ((sum / max) * 100).toFixed(0) : '0';
  const score = (await page.textContent('.result-score')).trim();
  const want = `${fmt(r2(sum))} / ${fmt(max)} pont (${pct}%)`;
  check(bad.length === 0, `${tag}: kérdésenkénti állapot és pont (${ids.length} kérdés)${bad.length ? ' — ' + bad.join('; ') : ''}`);
  check(score === want, `${tag}: összesítés '${score}' (várt '${want}')`);
  const uncertainQs = ids.filter((id) => byId[id].uncertain).length;
  const tags = await page.locator('.fs-uncertain-tag').count();
  check(tags === uncertainQs, `${tag}: 'bizonytalan válasz' címke ${tags} kérdésnél (várt ${uncertainQs})`);
  const uncertainBlanks = ids.reduce((s, id) => s + (byId[id].blanks || []).filter((b) => b.uncertain).length, 0);
  const marks = await page.locator('.fs-warn-mark').count();
  const reasons = await page.locator('.fs-uncertain').count();
  check(marks === uncertainBlanks && reasons === uncertainBlanks, `${tag}: ⚠ és ok ${marks}/${reasons} helyen (várt ${uncertainBlanks})`);
  const expl = ids.filter((id) => byId[id].explanation).length;
  check((await page.locator('.review-expl').count()) === expl, `${tag}: indoklás ${expl} kérdésnél`);
  return score;
}

async function round(page, cdp, type, mode, device, tag, shot) {
  const { ids, avail } = await startRound(page, { types: [type] });
  const want = bank.filter((q) => q.type === type).length;
  check(ids.length === want && avail === want, `${tag}: ${TYPE_LABELS[type]} szűrő ${ids.length} kérdés (bank: ${want})`);
  const counter = { n: 0 };
  for (const id of ids) await fillQuestion(page, cdp, byId[id], mode, device, counter);
  if (shot?.quiz) {
    await page.locator('.fs-q').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${shots}/${shot.quiz}` });
  }
  await overflowOk(page, `${type} kérdéslista`, tag);
  const score = await submitAndCheck(page, ids, mode, `${tag} ${TYPE_LABELS[type]} ${mode}`);
  await overflowOk(page, `${type} kiértékelés`, tag);
  if (shot?.result) await page.screenshot({ path: `${shots}/${shot.result}`, fullPage: !!shot.full });
  return score;
}

async function filterChecks(page, tag) {
  await openPractice(page);
  check((await available(page)) === bank.length, `${tag}: szűrő nélkül ${bank.length} elérhető`);
  for (const t of TYPES) {
    await chip(page, TYPE_LABELS[t]).click();
    const n = await available(page);
    check(n === bank.filter((q) => q.type === t).length, `${tag}: típusszűrő ${TYPE_LABELS[t]} = ${n}`);
    await chip(page, TYPE_LABELS[t]).click();
  }
  const topic = bank[0].topicLabel;
  await chip(page, topic).click();
  const nTopic = bank.filter((q) => q.topicLabel === topic).length;
  check((await available(page)) === nTopic, `${tag}: témakör ${topic} = ${nTopic}`);
  await chip(page, 'Kitöltős').click();
  const nBoth = bank.filter((q) => q.topicLabel === topic && q.type === 'kitoltos').length;
  check((await available(page)) === nBoth, `${tag}: témakör + Kitöltős = ${nBoth}`);
  await chip(page, 'Kitöltős').click();
  await chip(page, topic).click();
  await chip(page, '2020 ZH').click();
  const n2020 = bank.filter((q) => q.exams.includes('2020 ZH')).length;
  check((await available(page)) === n2020, `${tag}: vizsga 2020 ZH = ${n2020}`);
  await chip(page, 'FEHER-gyűjtemény').click();
  const nFeher = bank.filter((q) => q.exams.length === 0).length;
  check((await available(page)) === n2020 + nFeher, `${tag}: 2020 ZH + FEHER-gyűjtemény = ${n2020 + nFeher}`);
  await chip(page, '2020 ZH').click();
  check((await available(page)) === nFeher, `${tag}: FEHER-gyűjtemény = ${nFeher}`);
  await chip(page, 'FEHER-gyűjtemény').click();
  await page.uncheck('.fs-uncertain-toggle');
  const nSure = bank.filter((q) => !q.uncertain).length;
  check((await available(page)) === nSure, `${tag}: bizonytalanok nélkül = ${nSure}`);
  await chip(page, 'Kitöltős').click();
  const nSureK = bank.filter((q) => !q.uncertain && q.type === 'kitoltos').length;
  check((await available(page)) === nSureK, `${tag}: bizonytalanok nélkül + Kitöltős = ${nSureK}`);
  // alap kérdésszám: 10
  await chip(page, 'Kitöltős').click();
  await page.check('.fs-uncertain-toggle');
  check((await page.inputValue('#fs-count')) === '10', `${tag}: alapértelmezett kérdésszám 10`);
  await page.click('text=Gyakorlás indítása');
  check((await page.locator('.fs-q').count()) === 10, `${tag}: alapbeállítással 10 kérdés`);
}

// Sorrend: a kevert kezdősorrend nem helyes, és az „Ez a sorrendem” gomb válasznak veszi.
async function acceptOrderCheck(page, tag) {
  const { ids } = await startRound(page, { types: ['sorrend'] });
  const q = byId[ids[0]];
  const qEl = page.locator(`.fs-q[data-qid="${q.id}"]`);
  const shown = (await qEl.locator('.fs-order-text').allTextContents()).map((x) => x.trim());
  check(shown.join('|') !== q.answer.join('|'), `${tag}: a sorrend kezdősorrendje kevert és nem a helyes`);
  await qEl.locator('.fs-order-accept').click();
  check((await page.textContent('.quiz-bar')).includes('Megválaszolva: 1 / 1'), `${tag}: „Ez a sorrendem” után megválaszolt`);
}

// Egy kitöltött hely koppintásos kivétele (mobil).
async function removeByTap(page, tag) {
  const { ids } = await startRound(page, { types: ['behuzos'] });
  const q = byId[ids[0]];
  const qEl = page.locator(`.fs-q[data-qid="${q.id}"]`);
  const slot = qEl.locator('.fs-slot[data-slot="0"]');
  await qEl.locator('.fs-palette .fs-chip').first().tap();
  check((await qEl.locator('.fs-chip.on').count()) === 1, `${tag}: koppintásra kiválasztott elem`);
  await slot.tap();
  const placed = (await slot.textContent()).trim();
  await slot.tap();
  const after = (await slot.textContent()).trim();
  check(placed === q.options[0] && after === '1.', `${tag}: helyre koppintva az elem kikerül ('${placed}' → '${after}')`);
  stats.removeTap++;
}

try {
  // --- Asztali, sötét téma ---
  {
    const { context, page, cdp } = await newPage({ viewport: { width: 1280, height: 1000 } }, 'asztali');
    await page.goto(`http://localhost:${PORT}/oprezh/`);
    await setTheme(page, 'dark');
    console.log('kezdőlap:', (await page.textContent('.hero .muted')).trim());
    check((await page.locator('.card', { hasText: 'Feladatsor-gyakorló' }).count()) === 1, 'asztali: kezdőlap-kártya „Feladatsor-gyakorló”');
    await page.screenshot({ path: `${shots}/asztali-sotet-kezdolap.png` });
    await filterChecks(page, 'asztali');
    await openPractice(page);
    await page.screenshot({ path: `${shots}/asztali-sotet-beallitas.png` });
    await overflowOk(page, 'beállítás', 'asztali');
    for (const t of TYPES) {
      const shot = t === 'behuzos' ? { quiz: 'asztali-sotet-behuzos-kitoltve.png' } : null;
      await round(page, cdp, t, 'correct', 'mouse', 'asztali sötét', shot);
    }
    for (const t of TYPES) {
      const shot = t === 'behuzos' ? { result: 'asztali-sotet-behuzos-reszpont.png', full: true }
        : t === 'kodosszeallitas' ? { result: 'asztali-sotet-kod-reszpont.png', full: true } : null;
      await round(page, cdp, t, 'mixed', 'mouse', 'asztali sötét', shot);
    }
    for (const t of TYPES) await round(page, cdp, t, 'empty', 'mouse', 'asztali sötét', null);
    await acceptOrderCheck(page, 'asztali sötét');
    // --- Asztali, világos téma ---
    await setTheme(page, 'light');
    await openPractice(page);
    await page.screenshot({ path: `${shots}/asztali-vilagos-beallitas.png` });
    await round(page, cdp, 'kodosszeallitas', 'correct', 'mouse', 'asztali világos', { quiz: 'asztali-vilagos-kod-kitoltve.png' });
    await round(page, cdp, 'kitoltos', 'mixed', 'mouse', 'asztali világos', { result: 'asztali-vilagos-kitoltos-reszpont.png' });
    await round(page, cdp, 'legordulo', 'mixed', 'mouse', 'asztali világos', { result: 'asztali-vilagos-legordulo-eredmeny.png', full: true });
    await context.close();
  }

  // --- Mobil (390×844, érintés), sötét és világos ---
  for (const theme of ['dark', 'light']) {
    const tag = `mobil ${theme === 'dark' ? 'sötét' : 'világos'}`;
    const name = theme === 'dark' ? 'sotet' : 'vilagos';
    const { context, page, cdp } = await newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, tag);
    await page.goto(`http://localhost:${PORT}/oprezh/`);
    await setTheme(page, theme);
    await openPractice(page);
    await overflowOk(page, 'beállítás', tag);
    await page.screenshot({ path: `${shots}/mobil-${name}-beallitas.png` });
    for (const t of TYPES) {
      const shot = t === 'behuzos' ? { quiz: `mobil-${name}-behuzos.png` } : t === 'kodosszeallitas' ? { quiz: `mobil-${name}-kod.png` } : null;
      await round(page, cdp, t, 'correct', 'touch', tag, shot);
    }
    for (const t of TYPES) {
      const shot = t === 'kodosszeallitas' ? { result: `mobil-${name}-kod-reszpont.png` } : t === 'sorrend' ? { result: `mobil-${name}-sorrend-reszpont.png` } : null;
      await round(page, cdp, t, 'mixed', 'touch', tag, shot);
    }
    await round(page, cdp, 'behuzos', 'empty', 'touch', tag, null);
    await removeByTap(page, tag);
    await context.close();
  }
  check(stats.mouseDrag > 0 && stats.touchDrag > 0 && stats.tap > 0, `elhelyezések: egérhúzás ${stats.mouseDrag}, érintéses húzás ${stats.touchDrag}, koppintás ${stats.tap}, kattintás (nem látható hely) ${stats.click}`);
  check(fails.filter((f) => / hely: /.test(f)).length === 0, 'minden behúzott elem a helyére került');
} catch (e) {
  fails.push(`kivétel: ${e.stack || e.message}`);
  console.log('KIVÉTEL', e);
} finally {
  const extra = fails.filter((f) => !results.some((r) => r.endsWith(f)));
  if (extra.length) console.log(`További hibák:\n${extra.join('\n')}`);
  console.log(`Esetek: ${results.length}, hibás: ${fails.length}`);
  console.log(errors.length ? `HIBÁK (pageerror/console): ${errors.join('; ')}` : 'Nincs hiba.');
  await browser.close();
  server.close();
  process.exitCode = fails.length || errors.length ? 1 : 0;
}
