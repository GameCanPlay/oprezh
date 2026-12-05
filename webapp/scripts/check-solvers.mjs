// A megoldók ellenőrzése: az AGENTS.md referenciaértékei és a samples.json minden mintájának
// Moodle-bejegyzései. Futtatás: `npm run check:solvers` (a webapp/ mappában). Hibánál 1-es kóddal lép ki.
//
// Moodle-szabály: correct:true -> a megoldó értéke azon a helyen egyenlő a beadottal,
// correct:false -> nem egyenlő. A `discrepancy: true` jelölésű bejegyzés eltérése a minta
// `knownDiscrepancy` szövegével „ismert eltérés”-ként jelenik meg, és nem buktatja az ellenőrzést.

import samples from '../src/data/samples.json' with { type: 'json' };
import {
  fcfs,
  sjf,
  runScheduler,
  runSequence,
  SCHEDULERS,
  DEFAULT_MULTILEVEL,
  DEFAULT_MFQ,
} from '../src/engine/scheduling.js';
import { fifo, lru, opt } from '../src/engine/paging.js';
import { simulateDeadlock, parseTaskLine } from '../src/engine/deadlock.js';
import { answerFor, checkMoodle, solveSample, formatValue } from '../src/engine/answers.js';
import { explainScheduling } from '../src/engine/explain/scheduling.js';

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

const sourceLabel = (s) => `${s.year} ${s.exam}, ${s.question}. kérdés`;

for (const practice of ['scheduling', 'paging', 'deadlock']) {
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

console.log(failures ? `\n${failures} hiba.` : '\nMinden ellenőrzés rendben.');
process.exit(failures ? 1 : 0);
