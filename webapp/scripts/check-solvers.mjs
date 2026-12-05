// A megoldók ellenőrzése: az AGENTS.md referenciaértékei és a samples.json minden mintájának
// Moodle-bejegyzései. Futtatás: `npm run check:solvers` (a webapp/ mappában). Hibánál 1-es kóddal lép ki.
//
// Moodle-szabály: correct:true -> a megoldó értéke azon a helyen egyenlő a beadottal,
// correct:false -> nem egyenlő. A `discrepancy: true` jelölésű bejegyzés eltérése a minta
// `knownDiscrepancy` szövegével „ismert eltérés”-ként jelenik meg, és nem buktatja az ellenőrzést.

import samples from '../src/data/samples.json' with { type: 'json' };
import { fcfs, sjf } from '../src/engine/scheduling.js';
import { fifo, lru, opt } from '../src/engine/paging.js';
import { simulateDeadlock, parseTaskLine } from '../src/engine/deadlock.js';
import { answerFor, checkMoodle, solveSample, formatValue } from '../src/engine/answers.js';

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

console.log(failures ? `\n${failures} hiba.` : '\nMinden ellenőrzés rendben.');
process.exit(failures ? 1 : 0);
