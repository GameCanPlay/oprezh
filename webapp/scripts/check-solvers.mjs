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
import {
  fcfs,
  sjf,
  runScheduler,
  runSequence,
  SCHEDULERS,
  DEFAULT_MULTILEVEL,
  DEFAULT_MFQ,
} from '../src/engine/scheduling.js';
import { fifo, lru, opt, PAGERS, actionCodes } from '../src/engine/paging.js';
import { simulateDeadlock, parseTaskLine } from '../src/engine/deadlock.js';
import { answerFor, checkMoodle, solveSample, formatValue, KINDS, deadlockTasks } from '../src/engine/answers.js';
import { explainScheduling } from '../src/engine/explain/scheduling.js';
import { explainPaging } from '../src/engine/explain/paging.js';
import { explainDeadlock } from '../src/engine/explain/deadlock.js';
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
import { buildTemplates, buildTfPool, buildExam, gradeItem, calcExpected, pickPart1, PART1_SIZE } from '../src/engine/zh2.js';
import { pickDistinct, distinctCount, variantKey } from '../src/engine/truefalse.js';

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

console.log('\nIgaz-hamis változatcsoportok (variantGroup):');
{
  const groups = new Map();
  for (const q of tfBank) if (q.variantGroup) groups.set(q.variantGroup, [...(groups.get(q.variantGroup) ?? []), q]);
  const mixed = [...groups].filter(([, qs]) => new Set(qs.map((q) => q.answer)).size > 1).map(([k]) => k);
  const desc = `${groups.size} csoport, ${[...groups.values()].flat().length} tétel; ismétlés nélkül ${distinctCount(tfBank)} kérdés adható fel`;
  if (mixed.length) fail(`${desc}; eltérő válasz egy csoportban: ${mixed.join(', ')}`);
  else ok(`${desc}, egy csoporton belül azonos a válasz`);
  const all = pickDistinct(tfBank, tfBank.length);
  const allKeys = all.map(variantKey);
  if (all.length !== distinctCount(tfBank) || new Set(allKeys).size !== allKeys.length) fail('pickDistinct: ismétlődő csoport vagy kimaradt kérdés');
  else ok(`pickDistinct a teljes bankon: ${all.length} kérdés, mind különböző csoportból`);
  const pool = buildTfPool(fsSources, tfBank);
  const poolIds = pool.map((x) => x.id);
  const poolGroups = pool.map((x) => x.group);
  const offBank = pool.filter((x) => x.answerFrom !== 'bank').length;
  if (new Set(poolIds).size !== poolIds.length) fail('a 2. rész igaz-hamis készletében ismétlődő id');
  else ok(`a 2. rész igaz-hamis készlete: ${pool.length} tétel, ${new Set(poolGroups).size} csoport, ${offBank} nincs a bankban`);
  const data = { samples, fsBank: bank, tfBank, fsSources };
  const probs = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const exam = buildExam(data, { seed, generated: true });
    const tf2 = exam.items.filter((it) => it.kind === 'tf').map((it) => it.tf.group);
    if (new Set(tf2).size !== tf2.length) probs.push(`seed ${seed}: a 2. részben két változat egy csoportból`);
    const part1 = pickPart1(tfBank, seed, tf2);
    const g1 = part1.map(variantKey);
    if (part1.length !== PART1_SIZE) probs.push(`seed ${seed}: az 1. rész ${part1.length} kérdés`);
    if (new Set(g1).size !== g1.length) probs.push(`seed ${seed}: az 1. részben két változat egy csoportból`);
    if (g1.some((g) => tf2.includes(g))) probs.push(`seed ${seed}: az 1. és a 2. rész ugyanazt kérdezi`);
  }
  if (probs.length) fail(`ZH-szimuláció igaz-hamis: ${probs.length} hiba, pl. ${probs.slice(0, 5).join('; ')}`);
  else ok(`ZH-szimuláció igaz-hamis (${SEEDS} seed): a 2. részben és az 1. részben nincs ismétlődő csoport, a két rész között sincs átfedés`);
}
// ---- Magyarázó nyomkövetés (opt-in `trace`) ----
// Determinisztikus véletlen bemenetek (mulberry32, fix mag). A segédek (PRNG, generátorok,
// szakaszkeret) a lapcsere- és holtpont-nyomkövetéshez is használhatók.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randInt = (rnd, min, max) => min + Math.floor(rnd() * (max - min + 1));

function randomTasks(rnd) {
  const n = randInt(rnd, 2, 5);
  const tasks = [];
  for (let i = 0; i < n; i++) {
    tasks.push({ id: `T${i + 1}`, arrival: randInt(rnd, 0, 6), burst: randInt(rnd, 1, 8), priority: randInt(rnd, 0, 3) });
  }
  tasks[0].arrival = 0;
  return tasks;
}

// A nyomkövetés `running` mezőjéből időegységenként kibontott futás CPU-nként.
function unitsFromTrace(trace, cpuCount) {
  const units = Array.from({ length: cpuCount }, () => []);
  if (!trace.length) return units;
  for (const u of units) for (let t = 0; t < trace[0].time; t++) u.push('idle');
  trace.forEach((ev, i) => {
    const next = trace[i + 1];
    const span = next ? next.time - ev.time : Math.max(0, ...ev.running.map((r) => (r ? r.remaining : 0)));
    for (let c = 0; c < cpuCount; c++) {
      const r = ev.running[c] ?? null;
      for (let k = 0; k < span; k++) units[c].push(r && k < r.remaining ? r.id : 'idle');
    }
  });
  return units;
}

function slicesFromUnits(units) {
  let end = units.length;
  while (end > 0 && units[end - 1] === 'idle') end -= 1;
  const out = [];
  for (let i = 0; i < end; i++) {
    const last = out[out.length - 1];
    if (last && last.id === units[i]) last.end = i + 1;
    else out.push({ id: units[i], start: i, end: i + 1 });
  }
  return out;
}

function stripTrailingIdle(timeline) {
  const out = timeline.map((s) => ({ ...s }));
  while (out.length && out[out.length - 1].id === 'idle') out.pop();
  return out;
}

// Egy eset ellenőrzése: trace-szel és anélkül azonos kimenet, a nyomkövetésből visszaépített
// idővonal, és a magyarázat. Hiba esetén a hiba szövege, különben null.
function checkSchedulingTrace(key, tasks, params) {
  const plain = runScheduler(key, tasks, params);
  const traced = runScheduler(key, tasks, { ...params, trace: true });
  const { trace, ...rest } = traced;
  if (!trace) return 'a trace mező hiányzik';
  if ('trace' in plain) return 'a trace mező trace nélkül is megjelent';
  if (JSON.stringify(plain) !== JSON.stringify(rest)) return 'a nyomkövetés megváltoztatta a kimenetet';
  const timelines = plain.timelines || [plain.timeline];
  const units = unitsFromTrace(trace, timelines.length);
  for (let c = 0; c < timelines.length; c++) {
    if (JSON.stringify(slicesFromUnits(units[c])) !== JSON.stringify(stripTrailingIdle(timelines[c]))) {
      return `a ${c + 1}. CPU idővonala nem áll vissza a nyomkövetésből`;
    }
  }
  let explained;
  try {
    explained = explainScheduling(tasks, traced, {});
  } catch (e) {
    return `explainScheduling hibát dobott: ${e.message}`;
  }
  if (explained.steps.length !== trace.length) return 'a magyarázat lépésszáma nem a nyomkövetés hossza';
  if (explained.steps.some((s) => !s.lines.length)) return 'van magyarázat nélküli lépés';
  if (JSON.stringify(explained.final.sequence) !== JSON.stringify(timelines.map((tl) => runSequence(tl)))) {
    return 'a magyarázat futási sorrendje nem egyezik a runSequence kimenetével';
  }
  return null;
}

const schedParamVariants = (key) => {
  if (key === 'srtf') return [{ cpus: 1 }, { cpus: 2 }];
  if (key === 'rr') return [{ quantum: 2 }, { quantum: 3 }];
  if (key === 'multilevel') return [{ config: DEFAULT_MULTILEVEL }];
  if (key === 'mfq') return [{ config: DEFAULT_MFQ }];
  return [{}];
};

const sampleTasks = (sample) =>
  sample.tasks.map((t) => ({
    id: t.id,
    arrival: Number(t.arrival),
    burst: Number(t.burst),
    priority: t.priority === undefined ? undefined : Number(t.priority),
  }));

console.log('\nMagyarázó nyomkövetés (ütemezés):');
{
  const rnd = mulberry32(20240501);
  const randomCases = [book, ...Array.from({ length: 200 }, () => randomTasks(rnd))];
  for (const key of Object.keys(SCHEDULERS)) {
    const problems = [];
    let cases = 0;
    for (const params of schedParamVariants(key)) {
      for (const tasks of randomCases) {
        cases += 1;
        const err = checkSchedulingTrace(key, tasks, params);
        if (err && problems.length < 3) problems.push(`${err} (${JSON.stringify(params)}, ${JSON.stringify(tasks)})`);
      }
    }
    if (problems.length) fail(`trace ${key}: ${problems.join('; ')}`);
    else ok(`trace ${key}: ${cases} eset rendben`);
  }

  const problems = [];
  for (const sample of samples.scheduling) {
    const cfg = sample.config || {};
    const err = checkSchedulingTrace(sample.algorithm, sampleTasks(sample), {
      quantum: cfg.quantum,
      cpus: cfg.cpus,
      config: cfg,
    });
    if (err) problems.push(`${sample.id}: ${err}`);
  }
  if (problems.length) fail(`trace minták: ${problems.join('; ')}`);
  else ok(`trace minták: ${samples.scheduling.length} ütemezési minta rendben`);
}

// Lapcsere: trace-szel és anélkül azonos kimenet, a nyomkövetésből visszaépített keretállapot
// = steps[i].frames, és a magyarázat. Hiba esetén a hiba szövege, különben null.
function checkPagingTrace(key, refs, frames, options) {
  const fn = PAGERS[key].fn;
  const plain = fn(refs, frames, options);
  const traced = fn(refs, frames, { ...options, trace: true });
  const { trace, ...rest } = traced;
  if (!trace) return 'a trace mező hiányzik';
  if ('trace' in plain) return 'a trace mező trace nélkül is megjelent';
  if (JSON.stringify(plain) !== JSON.stringify(rest)) return 'a nyomkövetés megváltoztatta a kimenetet';
  if (trace.length !== refs.length) return 'a nyomkövetés hossza nem a hivatkozások száma';
  const mem = new Array(frames).fill(null);
  for (let i = 0; i < trace.length; i++) {
    const ev = trace[i];
    if (ev.ref !== refs[i]) return `${i + 1}. hivatkozás: a trace lapja eltér`;
    if (ev.hit) {
      if (mem[ev.frame] !== ev.ref) return `${i + 1}. hivatkozás: a találat kerete nem a lapot tartalmazza`;
    } else if (!ev.blocked) {
      if (ev.free ? mem[ev.frame] !== null : mem[ev.frame] !== ev.victim) return `${i + 1}. hivatkozás: az áldozat nem egyezik`;
      mem[ev.frame] = ev.ref;
    }
    if (JSON.stringify(mem) !== JSON.stringify(plain.steps[i].frames)) {
      return `${i + 1}. hivatkozás: a nyomkövetésből visszaépített keretek eltérnek`;
    }
  }
  let explained;
  try {
    explained = explainPaging(refs, frames, traced);
  } catch (e) {
    return `explainPaging hibát dobott: ${e.message}`;
  }
  if (explained.steps.length !== refs.length) return 'a magyarázat lépésszáma nem a hivatkozások száma';
  if (explained.steps.some((s) => !s.lines.length)) return 'van magyarázat nélküli lépés';
  if (JSON.stringify(explained.final.codes) !== JSON.stringify(actionCodes(plain.steps))) {
    return 'a magyarázat kódsora nem egyezik az actionCodes kimenetével';
  }
  return null;
}

console.log('\nMagyarázó nyomkövetés (lapcsere):');
{
  const rnd = mulberry32(20240502);
  const randomCases = [
    { refs, frames: 3 },
    ...Array.from({ length: 200 }, () => ({
      refs: Array.from({ length: randInt(rnd, 8, 16) }, () => randInt(rnd, 0, randInt(rnd, 3, 7))),
      frames: randInt(rnd, 1, 5),
    })),
  ];
  for (const key of Object.keys(PAGERS)) {
    const problems = [];
    let cases = 0;
    for (const c of randomCases) {
      for (let lockSteps = 0; lockSteps <= 5; lockSteps++) {
        for (const loadSetsRefBit of [true, false]) {
          cases += 1;
          const options = { lockSteps, loadSetsRefBit };
          const err = checkPagingTrace(key, c.refs, c.frames, options);
          if (err && problems.length < 3) problems.push(`${err} (${JSON.stringify({ ...c, options })})`);
        }
      }
    }
    if (problems.length) fail(`trace ${key}: ${problems.join('; ')}`);
    else ok(`trace ${key}: ${cases} eset rendben`);
  }

  const problems = [];
  let cases = 0;
  for (const sample of samples.paging) {
    for (const q of [null, ...sample.questions.filter((x) => x.options)]) {
      cases += 1;
      const options = { ...(sample.options || {}), ...(q?.options || {}) };
      const err = checkPagingTrace(sample.algorithm, sample.refs.map(Number), Number(sample.frames), options);
      if (err) problems.push(`${sample.id}${q ? ` ${q.id}` : ''}: ${err}`);
    }
  }
  if (problems.length) fail(`trace lapcsere-minták: ${problems.join('; ')}`);
  else ok(`trace lapcsere-minták: ${samples.paging.length} minta, ${cases} beállítás rendben`);
}

// Holtpont: trace-szel és anélkül azonos kimenet (a lépések nyomkövetési mezői nélkül), a steps[k].cycle
// utolsó nem null értéke = deadlockTasks (holtpontnál), különben nincs kör, és a magyarázat nem dob.
const TRACE_STEP_KEYS = ['events', 'queues', 'edges', 'cycle'];
function checkDeadlockTrace(tasks, rules) {
  const plain = simulateDeadlock(tasks, { rules });
  const traced = simulateDeadlock(tasks, { rules, trace: true });
  if (plain.steps.some((s) => TRACE_STEP_KEYS.some((k) => k in s))) return 'nyomkövetési mező trace nélkül is megjelent';
  if (traced.steps.some((s) => TRACE_STEP_KEYS.some((k) => !(k in s)))) return 'nyomkövetési mező hiányzik';
  const stripped = {
    ...traced,
    steps: traced.steps.map((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !TRACE_STEP_KEYS.includes(k)))),
  };
  if (JSON.stringify(plain) !== JSON.stringify(stripped)) return 'a nyomkövetés megváltoztatta a kimenetet';
  const cycles = traced.steps.map((s) => s.cycle).filter(Boolean);
  if (plain.deadlock) {
    if (JSON.stringify(cycles[cycles.length - 1]) !== JSON.stringify(plain.deadlockTasks)) return 'az utolsó kör nem a deadlockTasks';
  } else if (cycles.length) return 'holtpont nélkül is van kör a nyomkövetésben';
  let explained;
  try {
    explained = explainDeadlock(tasks, traced, rules);
  } catch (e) {
    return `explainDeadlock hibát dobott: ${e.message}`;
  }
  if (explained.steps.length !== plain.steps.length) return 'a magyarázat lépésszáma nem a körök száma';
  if (explained.steps.some((s) => !s.lines.length)) return 'van magyarázat nélküli kör';
  if (explained.final.deadlock !== plain.deadlock) return 'a magyarázat holtpont-válasza eltér';
  return null;
}

function randomDeadlockTasks(rnd) {
  const n = randInt(rnd, 2, 4);
  return Array.from({ length: n }, (_, i) => {
    const held = new Set();
    const ops = Array.from({ length: randInt(rnd, 1, 6) }, () => {
      const roll = rnd();
      const r = `R${randInt(rnd, 1, 4)}`;
      if (roll < 0.15) return '0';
      if (held.has(r) && roll < 0.6) {
        held.delete(r);
        return `-${r}`;
      }
      held.add(r);
      return `+${r}`;
    });
    return { id: `T${i + 1}`, ops };
  });
}

console.log('\nMagyarázó nyomkövetés (holtpont):');
{
  const rnd = mulberry32(20240503);
  const named = [
    ['Ea08 holtpont-példa', ea08],
    ['biztonságos példa', safe],
    ['Ea08 26. dia', parseLines('T1,+R4,+R2,+R1,-R2,+R3\nT2,+R2,-R2,0\nT3,+R3,+R2,+R1,-R2\nT4,+R3,-R3,+R4,+R1')],
    ...samples.deadlock.map((s) => [s.id, deadlockTasks(s)]),
  ];
  const randomCases = Array.from({ length: 300 }, () => randomDeadlockTasks(rnd));
  for (const rules of ['egyszeru', 'zh']) {
    const problems = [];
    let deadlocks = 0;
    for (const [name, tasks] of named) {
      const err = checkDeadlockTrace(tasks, rules);
      if (err) problems.push(`${name}: ${err}`);
    }
    for (const tasks of randomCases) {
      const err = checkDeadlockTrace(tasks, rules);
      if (simulateDeadlock(tasks, { rules }).deadlock) deadlocks += 1;
      if (err && problems.length < 3) problems.push(`${err} (${JSON.stringify(tasks)})`);
    }
    if (problems.length) fail(`trace holtpont (${rules}): ${problems.join('; ')}`);
    else ok(`trace holtpont (${rules}): ${named.length} nevesített + ${randomCases.length} véletlen eset rendben (${deadlocks} holtponttal)`);
  }
}

console.log(failures ? `\n${failures} hiba.` : '\nMinden ellenőrzés rendben.');
process.exit(failures ? 1 : 0);
