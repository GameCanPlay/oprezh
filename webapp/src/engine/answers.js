// Kérdések helyes válasza és a felhasználói (vagy Moodle-) válasz összevetése.
//
// Egy gyakorló ("practice": 'scheduling' | 'paging' | 'deadlock' | 'laptabla') feladata egy minta (sample):
// a samples.json egy eleme, vagy a felhasználó saját feladata ugyanilyen alakban. A minta
// `questions` tömbjének minden kérdésére az `answerFor` a megoldó eredményéből adja a helyes választ,
// a `compareAnswer` mezőnként veti össze a felhasználó válaszával, a `checkMoodle` pedig a
// Moodle-képernyőképről átírt beadott válaszokkal (✓ → egyeznie kell, ✗ → el kell térnie).
//
// Új gyakorló vagy kérdéstípus: a PRACTICES táblába kell felvenni (solve + answer[type]),
// a válasz alakját a KINDS tábla adja.

import { runScheduler, runSequence, eventResponse, levelAt } from './scheduling.js';
import { PAGERS, actionCodes } from './paging.js';
import { simulateDeadlock, parseTaskLine } from './deadlock.js';
import { analyzeFigure, LAPTABLA_ANSWERS } from './laptabla.js';

// Kérdéstípus -> a válasz alakja.
//   sequence: tömb (elemenként hasonlítunk; `format: 'text'` esetén egybeírt szövegként, egy mezőben)
//   map:      kulcs (taszkcímke) -> érték
//   scalar:   egyetlen érték
//   set:      halmaz (tömb, a sorrend nem számít)
//   object:   nevesített mezők
export const KINDS = {
  order: 'sequence',
  actions: 'sequence',
  metric: 'map',
  level: 'map',
  eventResponse: 'map',
  roundOps: 'map',
  avgMetric: 'scalar',
  faults: 'scalar',
  deadlock: 'scalar',
  deadlockTasks: 'set',
  lastResourceOp: 'object',
  pageLocation: 'scalar',
  pageFault: 'scalar',
  loadAction: 'scalar',
  loadSource: 'scalar',
  diskLocation: 'object',
  physAddr: 'object',
  frameOwner: 'scalar',
  frameUsers: 'scalar',
  frameWriteBack: 'scalar',
};

export const METRIC_LABELS = {
  completion: 'befejezési idő',
  turnaround: 'körülfordulási idő',
  waiting: 'várakozási idő',
  response: 'válaszidő',
};

// ---- Ütemezés ----

function labelMap(sample) {
  const m = {};
  for (const t of sample.tasks) m[t.id] = t.label ?? t.id;
  return m;
}

function questionTasks(sample, question) {
  const labels = labelMap(sample);
  const all = sample.tasks.map((t) => ({ id: t.id, label: labels[t.id] }));
  if (!question.tasks) return dedupeByLabel(all);
  return question.tasks.map((l) => all.find((t) => t.label === l)).filter(Boolean);
}

function dedupeByLabel(list) {
  const seen = new Set();
  return list.filter((t) => (seen.has(t.label) ? false : seen.add(t.label)));
}

function solveScheduling(sample) {
  const tasks = sample.tasks.map((t) => ({
    id: t.id,
    arrival: Number(t.arrival),
    burst: Number(t.burst),
    priority: t.priority === undefined ? undefined : Number(t.priority),
  }));
  const cfg = sample.config || {};
  return runScheduler(sample.algorithm, tasks, { quantum: cfg.quantum, cpus: cfg.cpus, config: cfg });
}

const schedulingAnswers = {
  order(sample, q, result) {
    const labels = labelMap(sample);
    const tl = result.timelines ? result.timelines[q.cpu ?? 0] : result.timeline;
    return runSequence(tl || [], q.fromTime ?? 0, q.toTime ?? Infinity).map((id) => labels[id]);
  },
  metric(sample, q, result) {
    const out = {};
    for (const t of questionTasks(sample, q)) {
      out[t.label] = result.perTask.find((p) => p.id === t.id)?.[q.metric] ?? null;
    }
    return out;
  },
  avgMetric(sample, q, result) {
    return result.averages[q.metric];
  },
  level(sample, q, result) {
    const out = {};
    for (const t of questionTasks(sample, q)) out[t.label] = levelAt(result, t.id, q.time) ?? '—';
    return out;
  },
  eventResponse(sample, q, result) {
    const resp = eventResponse(result, sample.tasks, q.time);
    const out = {};
    for (const t of questionTasks(sample, q)) out[t.label] = resp[t.id];
    return out;
  },
};

// ---- Lapcsere ----
// A minta: { algorithm, frames, options, refs }; a kérdés `options`-a felülírja a mintáét
// (pl. a fagyasztásos második sorhoz). `withPage: true` kérdésnél a betöltés kódja a lap számát
// is tartalmazza (Moodle-zseton, pl. 'A4').

export function pagingOptions(sample, question) {
  return { ...(sample.options || {}), ...(question?.options || {}) };
}

export function solvePaging(sample, question) {
  const pager = PAGERS[sample.algorithm];
  if (!pager) throw new Error(`Ismeretlen lapcsere-algoritmus: ${sample.algorithm}`);
  return pager.fn(sample.refs.map(Number), Number(sample.frames), pagingOptions(sample, question));
}

const pagingResult = (sample, q, result) => (q.options ? solvePaging(sample, q) : result);

const pagingAnswers = {
  actions(sample, q, result) {
    const r = pagingResult(sample, q, result);
    const codes = actionCodes(r.steps);
    return q.withPage ? codes.map((c, i) => (/^[A-Z]$/.test(c) ? `${c}${r.steps[i].ref}` : c)) : codes;
  },
  faults(sample, q, result) {
    return pagingResult(sample, q, result).faults;
  },
};

// ---- Holtpont ----
// A minta: { rules, tasks: ['T1:+R1, 0,-R1', ...] } (a ZH írásmódja) vagy a gyakorló szöveges
// formája ('T1,+R1,0,-R1'); a toTaskLine az előbbit az utóbbira alakítja.

export function toTaskLine(line) {
  return String(line).trim().replace(/^([^,:\s]+)\s*:\s*/, '$1,').replace(/\s+/g, '');
}

export function deadlockTasks(sample) {
  return sample.tasks.map((l) => (typeof l === 'string' ? parseTaskLine(toTaskLine(l)) : l)).filter(Boolean);
}

function solveDeadlock(sample) {
  return simulateDeadlock(deadlockTasks(sample), { rules: sample.rules || 'egyszeru' });
}

// A `round`. kör művelete taszkonként. A szimuláció vége utáni körben (holtpont után a rendszer
// áll) a várakozó taszk művelete a blokkoló +R, a befejezetté '—'.
function opsInRound(sample, result, round) {
  const ops = result.roundOps[round - 1];
  if (ops) return { ...ops };
  const last = result.steps[result.steps.length - 1];
  const tasks = deadlockTasks(sample);
  const out = {};
  for (const t of tasks) {
    const res = last?.waitingFor[t.id];
    out[t.id] = res !== undefined ? `+${res}` : '—';
  }
  return out;
}

const deadlockAnswers = {
  roundOps(sample, q, result) {
    return opsInRound(sample, result, q.round ?? 3);
  },
  deadlock(sample, q, result) {
    return result.deadlock;
  },
  deadlockTasks(sample, q, result) {
    return result.deadlock ? [...result.deadlockTasks] : [];
  },
  lastResourceOp(sample, q, result) {
    const r = result.lastResourceOp;
    return r ? { round: r.round, task: r.task, res: r.res } : { round: null, task: null, res: null };
  },
};

export const LAST_OP_LABELS = { round: 'kör', task: 'taszk', res: 'erőforrás' };

// ---- Laptábla ----
// A minta: { figure, questions } (a figure sémája a laptabla.js-ben); a kérdés `page` vagy `frame`
// mezője adja, melyik sorra vonatkozik. A megoldó eredménye az analyzeFigure elemzése.

const laptablaAnswers = Object.fromEntries(
  Object.entries(LAPTABLA_ANSWERS).map(([type, fn]) => [type, (sample, q, result) => fn(result, q)]),
);

export const LAPTABLA_LABELS = { device: 'eszköz', block: 'blokk', frame: 'kezdőcím (keret)', offset: 'eltolás' };

export const PRACTICES = {
  scheduling: { solve: solveScheduling, answer: schedulingAnswers },
  paging: { solve: (sample) => solvePaging(sample), answer: pagingAnswers },
  deadlock: { solve: solveDeadlock, answer: deadlockAnswers },
  laptabla: { solve: (sample) => analyzeFigure(sample.figure), answer: laptablaAnswers },
};

export function solveSample(practice, sample) {
  const p = PRACTICES[practice];
  if (!p) throw new Error(`Ismeretlen gyakorló: ${practice}`);
  return p.solve(sample);
}

export function answerFor(practice, sample, question, result) {
  const fn = PRACTICES[practice]?.answer[question.type];
  if (!fn) throw new Error(`Nem támogatott kérdéstípus: ${practice}/${question.type}`);
  return fn(sample, question, result ?? solveSample(practice, sample));
}

// Alap kérdéssor saját (nem ZH-) feladathoz.
export function defaultQuestions(practice, opts = {}) {
  if (practice === 'scheduling') {
    const cpus = opts.cpus ?? 1;
    const orders =
      cpus > 1
        ? Array.from({ length: cpus }, (_, c) => ({
            id: `order-cpu${c}`,
            type: 'order',
            cpu: c,
            prompt: `Milyen sorrendben futnak a taszkok a(z) ${c + 1}. CPU-n?`,
          }))
        : [{ id: 'order', type: 'order', prompt: 'Milyen sorrendben kerülnek futó állapotba a taszkok?' }];
    return [
      ...orders,
      { id: 'waiting', type: 'metric', metric: 'waiting', prompt: 'Mennyi az egyes taszkok várakozási ideje?' },
      { id: 'avg-waiting', type: 'avgMetric', metric: 'waiting', prompt: 'Mennyi az átlagos várakozási idő?' },
    ];
  }
  if (practice === 'paging') {
    return [
      { id: 'actions', type: 'actions', prompt: 'Melyik keretbe tölti be a lapot a kernel az egyes hivatkozásoknál?' },
      { id: 'faults', type: 'faults', prompt: 'Hány laphiba történik összesen? (A kiszolgálatlan „*” kérés is laphiba.)' },
    ];
  }
  if (practice === 'deadlock') {
    return [
      { id: 'round-ops', type: 'roundOps', round: opts.round ?? 3, prompt: 'A taszkok melyik utasításának végrehajtása történt meg (vagy volt folyamatban) az adott körben?' },
      { id: 'deadlock', type: 'deadlock', prompt: 'Kialakul-e holtpont a teljes lefutás alatt?' },
      { id: 'deadlock-tasks', type: 'deadlockTasks', prompt: 'Holtpont esetén mely taszkok vesznek részt a körkörös várakozásban?' },
      { id: 'last-op', type: 'lastResourceOp', prompt: 'Melyik az utolsó végrehajtott erőforrásművelet (holtpont esetén az azt okozó)?' },
    ];
  }
  return [];
}

// ---- Összevetés ----

function isBlank(v) {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

function norm(v) {
  const s = String(v).replace(/\s+/g, '').toUpperCase();
  return s === 'NOOP' ? '0' : s; // a Moodle a 0 (egyéb) műveletet 'noop'-nak írja
}

function toNumber(v) {
  if (typeof v === 'number') return v;
  const s = String(v).trim().replace(',', '.');
  return s === '' ? NaN : Number(s);
}

// Egy mező egyezése. A számot számként (átlagnál 2 tizedesre kerekítve), a többit
// szóköz- és kisbetű-érzéketlen szövegként hasonlítjuk.
function sameValue(question, expected, given) {
  if (expected === undefined || expected === null) return isBlank(given) || norm(given) === '—';
  if (isBlank(given)) return false;
  if (typeof expected === 'number') {
    const g = toNumber(given);
    if (Number.isNaN(g)) return false;
    if (question.type === 'avgMetric') return Math.round(g * 100) === Math.round(expected * 100);
    return g === expected;
  }
  if (typeof expected === 'boolean') return expected === (given === true || norm(given) === 'TRUE' || norm(given) === 'IGEN');
  return norm(expected) === norm(given);
}

function joinSeq(seq) {
  return Array.isArray(seq) ? seq.join('') : String(seq ?? '');
}

function sameSet(a, b) {
  const x = [...(a || [])].map(norm).sort();
  const y = [...(b || [])].map(norm).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

// Mezőnkénti összevetés: [{ key, ok, skipped, expected, given }].
// Sorozatnál elemenként (a hiányzó és a fölös elem is hiba); üres felhasználói válasz: skipped.
export function compareAnswer(question, expected, given) {
  const kind = KINDS[question.type];
  if (kind === 'sequence') {
    if (question.format === 'text') {
      const exp = joinSeq(expected);
      const giv = Array.isArray(given) ? joinSeq(given) : given;
      return [{ key: 'all', expected: exp, given: giv, skipped: isBlank(giv), ok: !isBlank(giv) && norm(exp) === norm(giv) }];
    }
    // `prefilled`: az első ennyi elemet a feladat megadta, nem kell kitölteni, nem pontozzuk.
    const from = question.prefilled ?? 0;
    const exp = expected || [];
    const giv = Array.isArray(given) ? given : [];
    const n = Math.max(exp.length, giv.length);
    const keys = Array.from({ length: Math.max(n - from, 0) }, (_, k) => k + from);
    if (keys.every((i) => isBlank(giv[i]))) {
      return keys.map((i) => ({ key: i, expected: exp[i], given: undefined, skipped: true, ok: false }));
    }
    return keys.map((i) => ({
      key: i,
      expected: exp[i],
      given: giv[i],
      skipped: false,
      ok: exp[i] !== undefined && giv[i] !== undefined && sameValue(question, exp[i], giv[i]),
    }));
  }
  if (kind === 'map' || kind === 'object') {
    const g = given || {};
    return Object.keys(expected || {}).map((k) => {
      const skipped = isBlank(g[k]);
      return { key: k, expected: expected[k], given: g[k], skipped, ok: !skipped && sameValue(question, expected[k], g[k]) };
    });
  }
  if (kind === 'set') {
    const skipped = given === undefined || given === null;
    return [{ key: 'all', expected, given, skipped, ok: !skipped && sameSet(expected, given) }];
  }
  const skipped = isBlank(given);
  return [{ key: 'all', expected, given, skipped, ok: !skipped && sameValue(question, expected, given) }];
}

// A megoldó értéke a Moodle-bejegyzés helyén.
function valueAt(question, expected, entry) {
  const kind = KINDS[question.type];
  if (kind === 'sequence') {
    if (question.format === 'text' || entry.index === undefined) return joinSeq(expected);
    return expected?.[entry.index];
  }
  if (kind === 'map') return expected?.[entry.task];
  if (kind === 'object') return expected?.[entry.field];
  return expected;
}

// Moodle-bejegyzések ellenőrzése: correct:true -> a megoldó értéke egyenlő a beadottal,
// correct:false -> nem egyenlő. Eredmény: [{ entry, actual, equal, ok }].
export function checkMoodle(question, expected) {
  return (question.moodle || []).map((entry) => {
    const actual = valueAt(question, expected, entry);
    let equal;
    if (KINDS[question.type] === 'set') equal = sameSet(actual, entry.given);
    else if (actual === undefined) equal = false;
    else equal = sameValue(question, actual, entry.given);
    return { entry, actual, equal, ok: entry.correct ? equal : !equal };
  });
}

// Megjelenítés: tömb szóközzel, null '—', szám legfeljebb 2 tizedessel.
export function formatValue(v) {
  if (v === undefined || v === null || v === '') return '—';
  if (Array.isArray(v)) return v.length ? v.map(formatValue).join(' ') : '—';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === 'boolean') return v ? 'Igen' : 'Nem';
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${formatValue(x)}`).join(', ');
  return String(v);
}
