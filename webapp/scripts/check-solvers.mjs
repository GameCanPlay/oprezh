// A megoldók ellenőrzése: az AGENTS.md referenciaértékei és a samples.json minden mintájának
// Moodle-bejegyzései; a laptábla-mintáknál a feladatsor.json megfelelő tételével való egyezés és a
// generátor invariánsai is; a ZH-szimuláció számolós generátorai (engine/zhgen.js) és a 2. rész
// összeállítója (engine/zh2.js) 300 seedre. Futtatás: `npm run check:solvers` (a webapp/ mappában). Hibánál 1-es kóddal lép ki.
//
// Moodle-szabály: correct:true -> a megoldó értéke azon a helyen egyenlő a beadottal,
// correct:false -> nem egyenlő. A `discrepancy: true` jelölésű bejegyzés eltérése a minta
// `knownDiscrepancy` szövegével „ismert eltérés”-ként jelenik meg, és nem buktatja az ellenőrzést.

import { isDeepStrictEqual } from 'node:util';
import samples from '../src/data/samples.json' with { type: 'json' };
import bank from '../src/data/feladatsor.json' with { type: 'json' };
import { fcfs, sjf } from '../src/engine/scheduling.js';
import { fifo, lru, opt } from '../src/engine/paging.js';
import { simulateDeadlock, parseTaskLine } from '../src/engine/deadlock.js';
import { answerFor, checkMoodle, solveSample, formatValue, KINDS } from '../src/engine/answers.js';
import { EA06_EXAMPLE, checkFigure, generateTask, pageKind } from '../src/engine/laptabla.js';
import tfBank from '../src/data/questions.json' with { type: 'json' };
import fsSources from './sources/feladatsor_questions.json' with { type: 'json' };
import { pagingOptions, deadlockTasks as parsedDeadlockTasks } from '../src/engine/answers.js';
import { correctResponse } from '../src/engine/feladatsor.js';
import {
  generateSchedulingTask,
  generatePagingTask,
  generateDeadlockTask,
  GEN_TEMPLATES,
  DEADLOCK_TEXT_ANCHOR,
} from '../src/engine/zhgen.js';
import { buildTemplates, buildTfPool, buildExam, gradeItem, calcExpected } from '../src/engine/zh2.js';

let failures = 0;
const ok = (msg) => console.log(`  OK     ${msg}`);
const fail = (msg) => {
  failures += 1;
  console.log(`  HIBA   ${msg}`);
};
const expectEq = (name, actual, expected) =>
  actual === expected ? ok(`${name}: ${actual}`) : fail(`${name}: ${actual} (várt: ${expected})`);

console.log('Referenciaértékek (AGENTS.md):');
const book = [
  { id: 'T1', arrival: 0, burst: 24 },
  { id: 'T2', arrival: 0, burst: 3 },
  { id: 'T3', arrival: 0, burst: 3 },
];
expectEq('FCFS átlagos várakozás (24, 3, 3)', fcfs(book).averages.waiting, 17);
expectEq('SJF átlagos várakozás (24, 3, 3)', sjf(book).averages.waiting, 3);

const refs = '7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1'.split(' ').map(Number);
expectEq('FIFO laphibák (3 keret)', fifo(refs, 3).faults, 15);
expectEq('LRU laphibák (3 keret)', lru(refs, 3).faults, 12);
expectEq('OPT laphibák (3 keret)', opt(refs, 3).faults, 9);

// Ugyanaz, mint a DeadlockPractice.jsx EXAMPLE_DEADLOCK és EXAMPLE_SAFE szövege.
const parseLines = (text) => text.split('\n').map(parseTaskLine).filter(Boolean);
const ea08 = parseLines('T1,+R3,+R1,-R1,-R3\nT2,+R1,+R2,-R2,-R1\nT3,+R2,+R3,-R3,-R2');
const safe = parseLines('T1,+R1,+R2,-R2,-R1\nT2,+R1,+R2,-R2,-R1\nT3,+R3,-R3');
expectEq('Ea08 holtpont-példa holtpontra fut', simulateDeadlock(ea08).deadlock, true);
expectEq('Biztonságos példa holtpontra fut', simulateDeadlock(safe).deadlock, false);
expectEq('Ea08 holtpont-példa holtpontra fut (ZH-szabályok)', simulateDeadlock(ea08, { rules: 'zh' }).deadlock, true);
expectEq('Biztonságos példa holtpontra fut (ZH-szabályok)', simulateDeadlock(safe, { rules: 'zh' }).deadlock, false);

console.log('\nLaptábla (Ea06, 21. dia):');
const ea06 = { figure: EA06_EXAMPLE };
const ea = (type, extra = {}) => {
  try {
    return formatValue(answerFor('laptabla', ea06, { type, ...extra }));
  } catch (e) {
    return `hiba: ${e.message}`;
  }
};
expectEq('2. lap helye', ea('pageLocation', { page: 2 }), 'a 43. keretben');
expectEq('fizikai cím (2. lap, eltolás 489)', ea('physAddr'), 'frame: 43, offset: 489');
expectEq('4. lap betöltése', ea('loadSource', { page: 4 }), 'zero-fill');
expectEq('6. lap helye', ea('pageLocation', { page: 6 }), 'a háttértáron');
expectEq('6. lap a diszken', ea('diskLocation', { page: 6 }), 'device: swap, block: 13');
expectEq('1. lap betöltése', ea('loadSource', { page: 1 }), 'fill-from-text');
expectEq('57. keret lapja', ea('frameOwner', { frame: 57 }), 'egy másik taszk lapja');
expectEq('36. keret lapja', ea('frameOwner', { frame: 36 }), 'senki (szabad keret)');
expectEq('az ábra ellentmondásai', checkFigure(EA06_EXAMPLE).join('; ') || 'nincs', 'nincs');

const sourceLabel = (s) => `${s.year} ${s.exam}, ${s.question}. kérdés`;

for (const practice of ['scheduling', 'paging', 'deadlock', 'laptabla']) {
  const list = samples[practice] || [];
  console.log(`\nMinták: ${practice} (${list.length} db)`);
  for (const sample of list) {
    let result;
    try {
      result = solveSample(practice, sample);
    } catch (e) {
      fail(`${sample.id}: a megoldó hibát dobott: ${e.message}`);
      continue;
    }
    const problems = [];
    const known = [];
    let entries = 0;
    for (const q of sample.questions) {
      let expected;
      try {
        expected = answerFor(practice, sample, q, result);
      } catch (e) {
        problems.push(`${q.id}: ${e.message}`);
        continue;
      }
      for (const r of checkMoodle(q, expected)) {
        entries += 1;
        const where = r.entry.index !== undefined ? `${r.entry.index + 1}. hely` : r.entry.task ?? r.entry.field ?? 'válasz';
        const from = r.entry.from ? ` [${r.entry.from}]` : '';
        const desc = `${q.id} ${where}${from}: megoldó ${formatValue(r.actual)}, Moodle ${formatValue(r.entry.given)} ${r.entry.correct ? '✓' : '✗'}`;
        if (r.entry.discrepancy) {
          if (r.ok) problems.push(`${desc} (ismert eltérésnek jelölve, de már egyezik: a jelölést frissíteni kell)`);
          else known.push(desc);
        } else if (!r.ok) {
          problems.push(desc);
        }
      }
    }
    const head = `${sample.id} (${sourceLabel(sample.source)})`;
    if (problems.length) {
      fail(`${head}: eltérés: ${problems.join('; ')}`);
    } else if (known.length) {
      console.log(`  ISMERT ${head}: ismert eltérés: ${sample.knownDiscrepancy || '(nincs leírás)'} — ${known.join('; ')}`);
    } else {
      ok(`${head}: egyezik (${entries} Moodle-bejegyzés)`);
    }
  }
}

// A laptábla-minták és a feladatsor-bank: az ábra azonos, a ZH-kérdések promptja, választéka és
// helyes válasza egyezik a motoréval.
console.log('\nLaptábla-minták és a feladatsor-bank:');
for (const sample of samples.laptabla || []) {
  const item = bank.find((q) => (q.origIds || []).includes(sample.feladatsorId));
  if (!item) {
    fail(`${sample.id}: a feladatsor.json-ban nincs ${sample.feladatsorId} tétel`);
    continue;
  }
  const problems = [];
  if (!isDeepStrictEqual(item.figureData, sample.figure)) problems.push('a figureData eltér a minta ábrájától');
  let blanks = 0;
  for (const q of sample.questions) {
    if (q.feladatsorBlank === undefined) continue;
    blanks += 1;
    const b = item.blanks[q.feladatsorBlank];
    if (!b) {
      problems.push(`${q.id}: nincs ${q.feladatsorBlank}. blank`);
      continue;
    }
    if (b.prompt !== q.prompt) problems.push(`${q.id}: prompt '${q.prompt}' ≠ bank '${b.prompt}'`);
    if (!isDeepStrictEqual(b.choices, q.choices)) problems.push(`${q.id}: a választék eltér a bankétól`);
    const exp = answerFor('laptabla', sample, q);
    if (b.answer !== exp) problems.push(`${q.id}: motor '${exp}' ≠ bank '${b.answer}'`);
  }
  if (problems.length) fail(`${sample.id} ↔ ${item.id}: ${problems.join('; ')}`);
  else ok(`${sample.id} ↔ ${item.id}: az ábra és ${blanks} blank egyezik`);
  const warns = checkFigure(sample.figure);
  const unclear = sample.figure.pages.filter((p) => ['unknown', 'empty'].includes(pageKind(p))).map((p) => `${p.page}. lap`);
  if (warns.length) console.log(`  FIGYEL ${sample.id}: az ábra ellentmondásai: ${warns.join('; ')}`);
  if (unclear.length) console.log(`  INFO   ${sample.id}: nem egyértelmű sor(ok), kérdés nincs rájuk: ${unclear.join(', ')}`);
}

// A generátor invariánsai.
console.log('\nLaptábla-generátor (1…300. seed):');
const SEEDS = 300;
const genProblems = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const task = generateTask(seed);
  const p = (msg) => genProblems.push(`seed ${seed}: ${msg}`);
  const { figure, questions } = task;
  if (!isDeepStrictEqual(task, generateTask(seed))) p('ugyanaz a seed mást adott');
  for (const e of checkFigure(figure)) p(e);
  if (figure.pages.length < 8 || figure.pages.length > 9) p(`${figure.pages.length} lap`);
  if (figure.frames.length < 6 || figure.frames.length > 8) p(`${figure.frames.length} keret`);
  if (figure.frames.filter((f) => f.state === 'szabad').length < 2) p('2-nél kevesebb szabad keret');
  for (const pg of figure.pages) if (['unknown', 'empty'].includes(pageKind(pg))) p(`nem egyértelmű ${pg.page}. lap`);
  if (questions.length < 6 || questions.length > 8) p(`${questions.length} kérdés`);
  if (new Set(questions.map((q) => q.id)).size !== questions.length) p('ismétlődő kérdés-id');
  for (const q of questions) {
    if (!KINDS[q.type]) p(`${q.id}: ismeretlen típus`);
    let exp;
    try {
      exp = answerFor('laptabla', task, q);
    } catch (e) {
      p(`${q.id}: ${e.message}`);
      continue;
    }
    if (exp === undefined || exp === null) p(`${q.id}: nincs válasz`);
    if (KINDS[q.type] === 'object' && Object.values(exp).some((v) => v === null || v === undefined)) p(`${q.id}: hiányos válasz`);
    if (q.choices && !q.choices.includes(exp)) p(`${q.id}: a válasz ('${exp}') nincs a választékban`);
  }
}
if (genProblems.length) fail(`generátor: ${genProblems.length} hiba, pl. ${genProblems.slice(0, 5).join('; ')}`);
else ok(`generátor: ${SEEDS} seed, az ábrák ellentmondásmentesek, minden kérdésre van válasz, determinisztikus`);

// ---- ZH-szimuláció: a számolós generátorok és a 2. rész összeállítója ----
const hasAnswer = (v) => v !== undefined && !(typeof v === 'number' && Number.isNaN(v));

console.log(`\nZH-generátorok (1…${SEEDS}. seed):`);
{
  const probs = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const p = (msg) => probs.push(`seed ${seed}: ${msg}`);
    const task = generateSchedulingTask(samples, seed);
    if (!isDeepStrictEqual(task, generateSchedulingTask(samples, seed))) p('ugyanaz a seed mást adott');
    const labels = task.tasks.map((t) => t.label);
    if (new Set(labels).size !== labels.length) p('ismétlődő címke');
    const r = solveSample('scheduling', task);
    if ((r.timelines || [r.timeline]).some((tl) => tl.some((s) => s.id === 'idle'))) p('idle szelet');
    if (!task.questions.length) p('nincs kérdés');
    for (const q of task.questions) {
      let exp;
      try {
        exp = answerFor('scheduling', task, q, r);
      } catch (e) {
        p(`${q.id}: ${e.message}`);
        continue;
      }
      if (!Array.isArray(exp) || !exp.length) p(`${q.id}: nincs válasz`);
      else if (exp.some((x) => !labels.includes(x))) p(`${q.id}: nem taszkcímke a válaszban`);
    }
  }
  if (probs.length) fail(`ütemezés-generátor: ${probs.length} hiba, pl. ${probs.slice(0, 5).join('; ')}`);
  else ok(`ütemezés-generátor: ${SEEDS} seed, egyedi címkék, nincs idle, minden kérdésre van válasz, determinisztikus`);
}
{
  const probs = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const p = (msg) => probs.push(`seed ${seed}: ${msg}`);
    const task = generatePagingTask(samples, seed);
    if (!isDeepStrictEqual(task, generatePagingTask(samples, seed))) p('ugyanaz a seed mást adott');
    const tpl = samples.paging.find((s) => s.id === task.templateId);
    if (task.refs.length !== tpl.refs.length) p(`hossz ${task.refs.length} ≠ ${tpl.refs.length}`);
    for (const q of task.questions) {
      const from = q.prefilled ?? 0;
      if (new Set(task.refs.slice(0, from)).size !== from) p(`${q.id}: a megadott első lapok nem különbözők`);
      let exp;
      try {
        exp = answerFor('paging', task, q);
      } catch (e) {
        p(`${q.id}: ${e.message}`);
        continue;
      }
      const opts = pagingOptions(task, q);
      const letters = Array.from({ length: task.frames }, (_, i) => String.fromCharCode(65 + i));
      exp.forEach((c, i) => {
        const choices = ['-', ...letters.map((l) => (q.withPage ? `${l}${task.refs[i]}` : l)), ...(opts.lockSteps > 0 ? ['*'] : [])];
        if (!choices.includes(c)) p(`${q.id}: a(z) ${i + 1}. kód ('${c}') nincs a választékban`);
      });
    }
  }
  if (probs.length) fail(`lapcsere-generátor: ${probs.length} hiba, pl. ${probs.slice(0, 5).join('; ')}`);
  else ok(`lapcsere-generátor: ${SEEDS} seed, a sablon hossza, különböző megadott lapok, minden kód a választékban, determinisztikus`);
}
{
  const probs = [];
  let deadlocks = 0;
  const tpl = samples.deadlock.find((s) => s.id === GEN_TEMPLATES.deadlock[0]);
  if (!tpl.text.includes(DEADLOCK_TEXT_ANCHOR)) fail(`holtpont-generátor: a sablonszövegben nincs „${DEADLOCK_TEXT_ANCHOR}”`);
  for (let seed = 1; seed <= SEEDS; seed++) {
    const p = (msg) => probs.push(`seed ${seed}: ${msg}`);
    const task = generateDeadlockTask(samples, seed);
    if (!isDeepStrictEqual(task, generateDeadlockTask(samples, seed))) p('ugyanaz a seed mást adott');
    const tasks = parsedDeadlockTasks(task);
    if (tasks.length !== 4) p(`${tasks.length} taszk`);
    for (const t of tasks) {
      const held = new Set();
      let resOps = 0;
      for (const op of t.ops) {
        if (op === '0') continue;
        resOps += 1;
        const r = op.slice(1);
        if (op[0] === '+') {
          if (held.has(r)) p(`${t.id}: birtokolt ${r} újrafoglalása`);
          held.add(r);
        } else {
          if (!held.has(r)) p(`${t.id}: nem birtokolt ${r} felszabadítása`);
          held.delete(r);
        }
      }
      if (resOps < 2) p(`${t.id}: 2-nél kevesebb erőforrásművelet`);
    }
    const r = simulateDeadlock(tasks, { rules: 'zh' });
    const allDone = r.steps[r.steps.length - 1]?.finished.length === tasks.length;
    if (!r.deadlock && !allDone) p('nem holtponttal és nem a taszkok befejezésével állt le');
    if (r.roundOps.length < 3) p(`${r.roundOps.length} kör`);
    if (!r.lastResourceOp) p('nincs utolsó erőforrásművelet');
    if (r.deadlock) deadlocks += 1;
    for (const q of task.questions) {
      try {
        const exp = answerFor('deadlock', task, q);
        if (!hasAnswer(exp) || exp === null) p(`${q.id}: nincs válasz`);
      } catch (e) {
        p(`${q.id}: ${e.message}`);
      }
    }
  }
  const ratio = deadlocks / SEEDS;
  if (ratio < 0.4 || ratio > 0.9) probs.push(`a holtpontos arány ${(ratio * 100).toFixed(0)}% (várt: 40–90%)`);
  if (probs.length) fail(`holtpont-generátor: ${probs.length} hiba, pl. ${probs.slice(0, 5).join('; ')}`);
  else ok(`holtpont-generátor: ${SEEDS} seed, jól formált sorok, ZH-szabályokkal holtpontra vagy végig fut, ≥ 3 kör, minden kérdésre van válasz, determinisztikus; holtpontos: ${(ratio * 100).toFixed(0)}%`);
}

console.log('\nZH 2. rész: sablonok és igaz-hamis készlet:');
{
  const templates = buildTemplates(fsSources, bank, samples);
  expectEq('sablonok száma (2024–2025)', templates.length, 5);
  const laptablaIds = new Set(bank.filter((q) => q.figureData).flatMap((q) => q.origIds || []));
  for (const t of templates) {
    const probs = [];
    for (const it of t.items) {
      if (['scheduling', 'paging', 'deadlock'].includes(it.slot) && !it.sampleId) probs.push(`${it.q}. kérdés: nincs samples-minta`);
      if (it.slot === 'laptabla' && !laptablaIds.has(it.origId)) probs.push(`${it.q}. kérdés: nincs figureData-s tétel`);
    }
    const total = t.items.reduce((s, it) => s + it.points, 0);
    const desc = `${t.label}: ${t.items.length} kérdés, névleges ${total} pont (${t.items.map((it) => it.slot).join(' ')})`;
    if (probs.length) fail(`${desc}: ${probs.join('; ')}`);
    else ok(desc);
  }
  const dec = templates.find((t) => t.label === '2024 ZH (12.05.)');
  expectEq('2024 ZH (12.05.) névleges pontösszege', dec ? dec.items.reduce((s, it) => s + it.points, 0) : null, 45);

  const pool = buildTfPool(fsSources, tfBank);
  const conflicts = pool.filter((x) => x.answerFrom === 'bank' && x.occAnswers.some((a) => a !== x.answer));
  const fromBank = pool.filter((x) => x.answerFrom === 'bank').length;
  const desc = `igaz-hamis készlet: ${pool.length} állítás (${fromBank} válasza a questions.json-ból, ${pool.length - fromBank} az előfordulásból)`;
  if (conflicts.length) fail(`${desc}; ellentmondó válasz: ${conflicts.map((x) => x.id).join(', ')}`);
  else ok(desc);
}

console.log(`\nZH 2. rész összeállító (1…${SEEDS}. seed, generálás be és ki):`);
{
  const data = { samples, fsBank: bank, tfBank, fsSources };
  const correct = (it) => {
    if (it.kind === 'fs') return correctResponse(it.q);
    if (it.kind === 'tf') return it.tf.answer;
    return Object.fromEntries(calcExpected(it).map(({ q, expected }) => [q.id, expected]));
  };
  for (const generated of [false, true]) {
    const probs = [];
    let min = Infinity;
    let max = -Infinity;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const p = (msg) => probs.push(`seed ${seed}: ${msg}`);
      const exam = buildExam(data, { seed, generated });
      if (!isDeepStrictEqual(exam, buildExam(data, { seed, generated }))) p('ugyanaz a seed mást adott');
      const keys = exam.items.map((it) => it.key);
      if (new Set(keys).size !== keys.length) p('ismétlődő tétel');
      const calc = exam.items.filter((it) => it.kind === 'calc');
      const gen = calc.filter((it) => it.origin === 'generated').length;
      const want = generated ? Math.ceil(calc.length / 2) : 0;
      if (gen !== want) p(`${gen} generált elem (várt: ${want})`);
      for (const it of exam.items) {
        if (it.origin === 'real') {
          if (!it.sources.length || it.sources.some((s) => !/^\d{4} /.test(s.label) || !Number.isInteger(s.q))) p(`${it.key}: hiányos forrás`);
        } else if (it.sources.length) p(`${it.key}: generált elemnek forrása van`);
        if (it.kind === 'calc') {
          try {
            for (const { q, expected } of calcExpected(it)) if (!hasAnswer(expected)) p(`${it.key}/${q.id}: nincs válasz`);
          } catch (e) {
            p(`${it.key}: ${e.message}`);
            continue;
          }
        }
        const full = gradeItem(it, correct(it));
        if (full.earned !== full.max) p(`${it.key}: helyes válaszra ${full.earned}/${full.max}`);
        const empty = gradeItem(it, undefined);
        if (empty.earned !== 0 || empty.status !== 'nincs-valasz') p(`${it.key}: üres válaszra ${empty.earned} (${empty.status})`);
      }
      min = Math.min(min, exam.maxPoints);
      max = Math.max(max, exam.maxPoints);
    }
    if (min < 30 || max > 60) probs.push(`a maximum ${min}–${max} pont (várt: 30 és 60 között)`);
    const name = `összeállító, generálás ${generated ? 'be' : 'ki'}`;
    if (probs.length) fail(`${name}: ${probs.length} hiba, pl. ${probs.slice(0, 5).join('; ')}`);
    else ok(`${name}: ${SEEDS} seed, determinisztikus, nincs ismétlődés, forrással jelölt valódi elemek, helyes válaszra teljes pont, üresre 0; a 2. rész maximuma ${min}–${max} pont`);
  }
}

console.log(failures ? `\n${failures} hiba.` : '\nMinden ellenőrzés rendben.');
process.exit(failures ? 1 : 0);
