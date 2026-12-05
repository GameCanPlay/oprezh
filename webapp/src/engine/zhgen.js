// Seedelt, ZH-szerű számolós feladatok a ZH-szimulációhoz (UI és JSON-import nélkül).
//
// Minden generátor a samples.json egy-egy mintáját veszi sablonnak (szöveg, algoritmus, beállítás és
// a Moodle-ben ténylegesen feltett kérdések), és új bemenetet (taszklistát, hivatkozási sort,
// taszk-utasításokat, laptábla-ábrát) sorsol hozzá. A kimenet a samples.json elemeivel azonos alakú,
// így az answers.js megoldja és pontozza. Ugyanaz a seed mindig ugyanazt a feladatot adja.

import { simulateDeadlock } from './deadlock.js';
import { solveSample, deadlockTasks } from './answers.js';
import { generateTask, mulberry32 } from './laptabla.js';

// A korábbi ZH-feladatok Moodle-pontszáma (a samples.json moodleStatus-ából). A 2022-zh-7 és a
// 2020-zh-13 pontja a képen nem látszik: a feladatsor 35 pontos összegéből levezetve (9 és 6).
export const SAMPLE_POINTS = {
  '2025-zh-1': 8,
  '2024-pzh-8': 8,
  '2023-zh1-7': 7,
  '2023-zh2-7': 7,
  '2022-zh-7': 9,
  '2020-zh-5': 4,
  '2020-zh-6': 6,
  '2025-pzh-8': 15,
  '2024-zh-13': 12,
  '2023-pzh-14': 9,
  '2024-pzh-10': 15,
  '2025-zh-13': 7,
  '2023-zh1-14': 8,
  '2023-zh2-14': 8,
  '2020-zh-13': 6,
  '2025-zh-11': 12,
  '2024-zh-8': 12,
  '2024-i-3': 12,
  '2025-zh-7': 2,
  '2024-zh-4': 2,
  '2024-i-7': 2,
};
export const LAPTABLA_POINTS = 2;

// Sablonminták: szöveg szerint egyedi példányok (az azonos szövegű ismétlésekből egy).
export const GEN_TEMPLATES = {
  scheduling: ['2025-zh-1', '2023-zh1-7', '2022-zh-7', '2020-zh-5', '2020-zh-6'],
  paging: ['2023-pzh-14', '2025-zh-13', '2023-zh1-14', '2020-zh-13'],
  deadlock: ['2025-zh-11'],
};

// A Moodle-ben ténylegesen feltett kérdések (a „(A ZH nem kérdezte.)” kérdések nélkül).
export const askedQuestions = (sample) => sample.questions.filter((q) => q.moodle && q.moodle.length);
const stripMoodle = (qs) => qs.map(({ moodle, ...q }) => q);

function rng(seed) {
  const rnd = mulberry32(seed);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  return { rnd, int, pick };
}

function findSample(samples, practice, id) {
  const s = (samples[practice] || []).find((x) => x.id === id);
  if (!s) throw new Error(`Nincs ${practice}/${id} minta`);
  return s;
}

// ---- Ütemezés ----

export function generateSchedulingTask(samples, seed) {
  const { int, pick } = rng(seed);
  const tpl = findSample(samples, 'scheduling', pick(GEN_TEMPLATES.scheduling));
  const n = tpl.tasks.length;
  const withPriority = tpl.algorithm === 'multilevel';
  const longLabel = String(tpl.tasks[0].label).split(',').length >= 3;
  for (let attempt = 0; attempt < 500; attempt++) {
    const tasks = [];
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const arrival = i === 0 ? 0 : int(0, 5);
      const burst = int(1, 5);
      const priority = withPriority ? int(0, 1) : undefined;
      const label = longLabel ? `[${priority ?? 0},${arrival},${burst}]` : `[${arrival},${burst}]`;
      const t = { id: `T${i + 1}`, label, arrival, burst };
      if (withPriority) t.priority = priority;
      tasks.push(t);
      seen.add(label);
    }
    if (seen.size !== n) continue;
    if (withPriority && new Set(tasks.map((t) => t.priority)).size < 2) continue;
    const task = {
      id: `gen-scheduling-${seed}`,
      templateId: tpl.id,
      title: tpl.title,
      text: tpl.text,
      algorithm: tpl.algorithm,
      config: tpl.config,
      tasks,
      questions: stripMoodle(askedQuestions(tpl)),
      points: SAMPLE_POINTS[tpl.id],
    };
    const r = solveSample('scheduling', task);
    const timelines = r.timelines || [r.timeline];
    if (timelines.some((tl) => tl.some((s) => s.id === 'idle'))) continue;
    return task;
  }
  throw new Error(`ütemezés-generátor: nem sikerült feladatot sorsolni (seed ${seed})`);
}

// ---- Lapcsere ----

export function generatePagingTask(samples, seed) {
  const { int, pick } = rng(seed);
  const tpl = findSample(samples, 'paging', pick(GEN_TEMPLATES.paging));
  const questions = stripMoodle(askedQuestions(tpl));
  const prefilled = Math.max(0, ...questions.map((q) => q.prefilled ?? 0));
  const refs = [];
  while (refs.length < tpl.refs.length) {
    const p = int(1, 5);
    if (refs.length < prefilled && refs.includes(p)) continue;
    refs.push(p);
  }
  // A megadott cellákat a beviteli tábla mutatja, ezért a sablonszöveg erről szóló mondata kimarad.
  const text = tpl.text.replace(/\s*Az első három[^.]*\./, '');
  return {
    id: `gen-paging-${seed}`,
    templateId: tpl.id,
    title: tpl.title,
    text,
    algorithm: tpl.algorithm,
    frames: tpl.frames,
    options: tpl.options,
    refs,
    questions,
    points: SAMPLE_POINTS[tpl.id],
  };
}

// ---- Holtpont ----

export const DEADLOCK_TEXT_ANCHOR = '2 közös erőforrás (R1, R2)';

function resourceList(names) {
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} és ${names[names.length - 1]}`;
}

// Egy taszk jól formált utasítássora: csak birtokolt erőforrást szabadít fel, birtokoltat nem
// foglal újra, legalább 2 erőforrásművelet, a 0 (egyéb művelet) ritka.
function taskOps(int, rnd, resources) {
  const len = int(3, 6);
  const held = [];
  const ops = [];
  for (let i = 0; i < len; i++) {
    const free = resources.filter((r) => !held.includes(r));
    const roll = rnd();
    if (roll < 0.1 && i > 0) {
      ops.push('0');
    } else if (held.length && (roll < 0.45 || !free.length)) {
      const r = held.splice(int(0, held.length - 1), 1)[0];
      ops.push(`-${r}`);
    } else {
      const r = free[int(0, free.length - 1)];
      held.push(r);
      ops.push(`+${r}`);
    }
  }
  return ops;
}

export function generateDeadlockTask(samples, seed) {
  const { rnd, int } = rng(seed);
  const tpl = findSample(samples, 'deadlock', GEN_TEMPLATES.deadlock[0]);
  const wantDeadlock = rnd() < 0.7;
  let fallback = null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const nRes = int(2, 4);
    const resources = Array.from({ length: nRes }, (_, i) => `R${i + 1}`);
    const lines = [];
    for (let t = 1; t <= 4; t++) {
      let ops;
      do ops = taskOps(int, rnd, resources);
      while (ops.filter((o) => o !== '0').length < 2);
      lines.push({ id: `T${t}`, ops });
    }
    const used = resources.filter((r) => lines.some((l) => l.ops.some((o) => o.slice(1) === r)));
    if (used.length !== nRes) continue;
    const r = simulateDeadlock(lines, { rules: 'zh' });
    const allDone = r.steps.length && r.steps[r.steps.length - 1].finished.length === lines.length;
    if (!(r.deadlock || allDone) || r.roundOps.length < 3 || !r.lastResourceOp) continue;
    const task = {
      id: `gen-deadlock-${seed}`,
      templateId: tpl.id,
      title: `Négy taszk, ${nRes} erőforrás (${resources.join(', ')})`,
      text: tpl.text.replace(DEADLOCK_TEXT_ANCHOR, `${nRes} közös erőforrás (${resourceList(resources)})`),
      rules: 'zh',
      tasks: lines.map((l) => `${l.id}:${l.ops.join(',')}`),
      questions: stripMoodle(askedQuestions(tpl)),
      points: SAMPLE_POINTS[tpl.id],
    };
    if (r.deadlock === wantDeadlock) return task;
    fallback ||= task;
  }
  if (fallback) return fallback;
  throw new Error(`holtpont-generátor: nem sikerült feladatot sorsolni (seed ${seed})`);
}

// A holtpont-feladat erőforrásai (a DeadlockPractice képletével).
export function deadlockResources(task) {
  return [
    ...new Set(
      deadlockTasks(task).flatMap((t) => t.ops.map((o) => o.trim().replace(/^[+-]\s*/, '')).filter((r) => r !== '0')),
    ),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

// ---- Laptábla ----

export function generateLaptablaTask(samples, seed) {
  const { figure, questions } = generateTask(seed);
  const tpl = samples.laptabla[0];
  return {
    id: `gen-laptabla-${seed}`,
    templateId: tpl.id,
    title: 'Hol van a taszk lapja?',
    text: tpl.text,
    figure,
    questions: questions.slice(0, 2),
    points: LAPTABLA_POINTS,
  };
}

export const GENERATORS = {
  scheduling: generateSchedulingTask,
  paging: generatePagingTask,
  deadlock: generateDeadlockTask,
  laptabla: generateLaptablaTask,
};
