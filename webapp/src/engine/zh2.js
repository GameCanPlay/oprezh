// A ZH 2. részének összeállítója és pontozója, valamint a teljes ZH szabályai (UI és JSON-import nélkül).
//
// Sablon-módszer: a 2. rész egy véletlenül választott valódi korábbi (2024–2025-ös, 45 pontos)
// feladatsor szerkezetét másolja kérdésről kérdésre (sorrend, típus, a nem számolós helyeknél a pont),
// és minden helyre a bankból egy azonos típusú feladatot tesz:
//   tf        igaz-hamis (1 pont, nincs negatív pont): a korábbi feladatsorok igaz-hamis kérdései
//   fs        nem számolós kérdés a feladatsor.json-ból (azonos típus, lehetőleg azonos pont)
//   laptabla  laptábla-értelmezés (2 pont)
//   scheduling, paging, deadlock  számolós feladat: valódi ZH-minta vagy (kapcsolható) generált
// Pontozás: nincs negatív pont, a több mezőből álló feladat arányos részpontot kap.

import { gradeQuestion, normalizeText } from './feladatsor.js';
import { answerFor, compareAnswer, solveSample } from './answers.js';
import { mulberry32 } from './laptabla.js';
import { GENERATORS, SAMPLE_POINTS, LAPTABLA_POINTS, askedQuestions } from './zhgen.js';
import { pickDistinct, variantKey } from './truefalse.js';

export const PART1_SECONDS = 10 * 60;
export const PART2_SECONDS = 30 * 60;
export const PART1_SIZE = 15;
export const PART1_GATE = 8; // az egészre kerekített 1. rész-pont ez alatt: a 2. rész nem kezdhető el
export const PART1_PASS_RATIO = 0.6;
export const TOTAL_PASS_RATIO = 0.4;
// A mostani ZH 2. része 45 pontos. Az összeállított feladatsor nyers maximuma a régi feladatok
// saját pontszámai miatt eltérhet; az eredményt ezért 45 pontra skálázzuk.
export const PART2_SCALE_MAX = 45;
export const MIN_TEMPLATE_YEAR = 2024;

export const CALC_SLOTS = ['scheduling', 'paging', 'deadlock', 'laptabla'];
const CALC_TYPES = { ütemezés: 'scheduling', lapcsere: 'paging', holtpont: 'deadlock' };

const round2 = (x) => Math.round(x * 100) / 100;
const dirOf = (file) => file.split('/').slice(0, -1).join('/');
const SAMPLE_PREFIX = 'anyagok/korabbi_zhk/';

// '2,25/3,00' → 3; '1.0' → 1
export function scorePoints(score) {
  const s = String(score ?? '');
  const den = s.includes('/') ? s.split('/')[1] : s;
  return Number(den.replace(',', '.'));
}

function seededTools(seed) {
  const rnd = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return { rnd, pick, shuffle };
}

const sampleSources = (s) => [s.source, ...(s.otherSources || [])];

// A samples.json mintája, amely a feladatsor adott számolós kérdése (fájl és kérdésszám szerint).
export function sampleForSlot(samples, practice, entry) {
  const file = SAMPLE_PREFIX + entry.file;
  return (samples[practice] || []).find((s) =>
    sampleSources(s).some((src) => src.file === file && src.question === entry.q),
  );
}

export function buildTemplates(fsSources, fsBank, samples) {
  const laptablaIds = new Set(fsBank.filter((q) => q.figureData).flatMap((q) => q.origIds || []));
  const groups = new Map();
  const group = (e) => {
    const key = `${e.exam}|${dirOf(e.file)}`;
    if (!groups.has(key)) groups.set(key, { key, label: e.label, year: e.year, items: [] });
    return groups.get(key);
  };
  for (const e of fsSources.questions) {
    if (e.part !== 'feladatsor' || e.year < MIN_TEMPLATE_YEAR) continue;
    const g = group(e);
    if (e.type === 'igaz-hamis') g.items.push({ q: e.q, slot: 'tf', points: 1, origId: e.id });
    else if (laptablaIds.has(e.id)) g.items.push({ q: e.q, slot: 'laptabla', points: LAPTABLA_POINTS, origId: e.id });
    else g.items.push({ q: e.q, slot: 'fs', type: e.type, points: scorePoints(e.score), origId: e.id });
  }
  for (const e of fsSources.computational) {
    if (e.year < MIN_TEMPLATE_YEAR) continue;
    const slot = CALC_TYPES[e.type.split(' ')[0]];
    if (!slot) throw new Error(`Ismeretlen számolós típus: ${e.type}`);
    const sample = samples ? sampleForSlot(samples, slot, e) : null;
    group(e).items.push({ q: e.q, slot, sampleId: sample?.id ?? null, points: sample ? SAMPLE_POINTS[sample.id] : null });
  }
  const list = [...groups.values()];
  for (const g of list) g.items.sort((a, b) => a.q - b.q);
  return list.sort((a, b) => a.year - b.year || a.label.localeCompare(b.label, 'hu'));
}

// Az igaz-hamis helyek készlete: a korábbi feladatsorok igaz-hamis kérdései bank-tételenként
// csoportosítva. A bank-tételt a feladatsor-id (`fsIds`), ennek hiányában a szöveg azonosítja;
// bankban nem szereplő kérdés a saját szövegével alkot csoportot. A válasz a bank-tételé, ha nincs
// ilyen, az előfordulásé. A `group` a változatcsoport kulcsa (lásd truefalse.js).
export function buildTfPool(fsSources, tfBank) {
  const byText = new Map(tfBank.map((q) => [normalizeText(q.statement), q]));
  const byFsId = new Map(tfBank.flatMap((q) => (q.fsIds ?? []).map((f) => [f, q])));
  const groups = new Map();
  for (const e of fsSources.questions) {
    if (e.part !== 'feladatsor' || e.type !== 'igaz-hamis') continue;
    const bankItem = byFsId.get(e.id) ?? byText.get(normalizeText(e.text)) ?? null;
    const k = bankItem ? bankItem.id : `text:${normalizeText(e.text)}`;
    if (!groups.has(k)) groups.set(k, { bankItem, occ: [] });
    groups.get(k).occ.push(e);
  }
  const pool = [];
  for (const { bankItem, occ } of groups.values()) {
    const occAnswers = occ.map((o) => o.answer).filter((a) => a !== null && a !== undefined);
    const id = bankItem ? bankItem.id : `fstf-${occ[0].id}`;
    const answer = bankItem ? bankItem.answer : occAnswers.length ? occAnswers[0] : null;
    if (answer === null) continue;
    pool.push({
      id,
      group: bankItem ? variantKey(bankItem) : id,
      statement: bankItem ? bankItem.statement : occ[0].text,
      answer,
      explanation: bankItem?.explanation && bankItem.explanation !== '-' ? bankItem.explanation : '',
      topicLabel: bankItem?.topicLabel ?? null,
      answerFrom: bankItem ? 'bank' : 'occurrence',
      occAnswers,
      sources: occ.map((o) => ({ label: o.label, exam: o.exam, year: o.year, q: o.q, file: o.file })),
    });
  }
  return pool;
}

const fsZhSources = (q) =>
  q.sources.filter((s) => s.kind !== 'gyujtemeny').map((s) => ({ label: s.label, q: s.q, file: s.file }));

const calcSources = (s) =>
  sampleSources(s).map((src) => ({ label: `${src.year} ${src.exam}`, q: src.question, file: src.file }));

// Kevert kezdősorrend (n>1 esetén nem azonos a helyessel).
function displayOrderFor(items, shuffle) {
  if (items.length < 2) return [...items];
  let o;
  do o = shuffle(items);
  while (o.every((x, i) => x === items[i]));
  return o;
}

function pickFs(candidates, slot, pick) {
  const sameType = candidates.filter((q) => q.type === slot.type);
  const samePts = sameType.filter((q) => q.points === slot.points);
  if (samePts.length) return pick(samePts);
  if (sameType.length) return pick(sameType);
  if (!candidates.length) return null;
  const best = Math.min(...candidates.map((q) => Math.abs(q.points - slot.points)));
  return pick(candidates.filter((q) => Math.abs(q.points - slot.points) === best));
}

// Egy 2. rész-feladatsor. data = { samples, fsBank, tfBank, fsSources }.
// Kimenet: { seed, generated, template: { key, label }, items, maxPoints }.
export function buildExam(data, { seed, generated }) {
  const { samples, fsBank, tfBank, fsSources } = data;
  const { rnd, pick, shuffle } = seededTools(seed);
  const templates = buildTemplates(fsSources, fsBank, samples);
  const tpl = pick(templates);
  const tfPool = buildTfPool(fsSources, tfBank);

  const calcIdx = tpl.items.map((it, i) => (CALC_SLOTS.includes(it.slot) ? i : -1)).filter((i) => i >= 0);
  const genCount = generated ? Math.ceil(calcIdx.length / 2) : 0;
  const genSet = new Set(shuffle(calcIdx).slice(0, genCount));

  const usedFs = new Set();
  const usedTf = new Set();
  const usedSamples = new Set();
  const items = [];

  tpl.items.forEach((slot, i) => {
    const num = items.length + 1;
    if (slot.slot === 'tf') {
      const t = pick(tfPool.filter((x) => !usedTf.has(x.group)));
      usedTf.add(t.group);
      items.push({ key: `tf-${t.id}`, num, kind: 'tf', origin: 'real', sources: t.sources, points: 1, tf: t });
      return;
    }
    if (slot.slot === 'fs') {
      const q = pickFs(
        fsBank.filter((x) => x.exams.length > 0 && !x.figureData && !usedFs.has(x.id)),
        slot,
        pick,
      );
      usedFs.add(q.id);
      const item = { key: `fs-${q.id}`, num, kind: 'fs', origin: 'real', sources: fsZhSources(q), points: q.points, q };
      if (q.type === 'sorrend') item.displayOrder = displayOrderFor(q.answer, shuffle);
      items.push(item);
      return;
    }
    const practice = slot.slot;
    const subSeed = 1 + Math.floor(rnd() * 999999999);
    if (genSet.has(i)) {
      const task = GENERATORS[practice](samples, subSeed);
      items.push({
        key: task.id,
        num,
        kind: 'calc',
        practice,
        origin: 'generated',
        sources: [],
        points: task.points,
        task,
        questions: task.questions,
      });
      return;
    }
    const list = samples[practice].filter((s) => !usedSamples.has(s.id));
    const s = pick(list);
    usedSamples.add(s.id);
    items.push({
      key: `real-${s.id}`,
      num,
      kind: 'calc',
      practice,
      origin: 'real',
      sources: calcSources(s),
      points: practice === 'laptabla' ? LAPTABLA_POINTS : SAMPLE_POINTS[s.id],
      task: s,
      questions: askedQuestions(s),
    });
  });

  const maxPoints = round2(items.reduce((sum, it) => sum + it.points, 0));
  return { seed, generated: !!generated, template: { key: tpl.key, label: tpl.label }, items, maxPoints };
}

// A lapcsere egybeírt („text”) kérdését is hivatkozásonként pontozzuk (mint a gyakorló).
// A prompt „(Moodle-ben egybeírva)” megjegyzése ilyenkor félrevezető, kimarad.
export const cellQuestion = (q) =>
  q.format === 'text' && q.type === 'actions'
    ? { ...q, format: undefined, prompt: q.prompt.replace(/\s*\(Moodle-ben egybeírva\)/, '') }
    : q;

function statusOf(earned, max, anyGiven) {
  if (!anyGiven) return 'nincs-valasz';
  if (earned >= max) return 'helyes';
  if (earned > 0) return 'reszben';
  return 'hibas';
}

// A számolós feladat kérdései a helyes válasszal: [{ q (a pontozott alak), expected }].
export function calcExpected(item) {
  const result = solveSample(item.practice, item.task);
  return item.questions.map((q0) => {
    const q = item.practice === 'paging' ? cellQuestion(q0) : q0;
    return { q, expected: answerFor(item.practice, item.task, q0, result) };
  });
}

// { earned, max, status, detail }. response: fs → a feladatsor.js válaszformája; tf → true/false;
// calc → { [kérdés-id]: válasz }.
export function gradeItem(item, response) {
  const max = item.points;
  if (item.kind === 'fs') {
    const g = gradeQuestion(item.q, response ?? null);
    return { earned: g.earned, max, status: g.status, detail: g };
  }
  if (item.kind === 'tf') {
    const given = response === true || response === false;
    const ok = given && response === item.tf.answer;
    const earned = ok ? max : 0;
    return { earned, max, status: statusOf(earned, max, given), detail: { ok, given: given ? response : null } };
  }
  const resp = response || {};
  const detail = {};
  let good = 0;
  let total = 0;
  let anyGiven = false;
  for (const { q, expected } of calcExpected(item)) {
    const fields = compareAnswer(q, expected, resp[q.id]);
    detail[q.id] = fields;
    total += compareAnswer(q, expected, undefined).length;
    good += fields.filter((f) => f.ok).length;
    if (fields.some((f) => !f.skipped)) anyGiven = true;
  }
  const earned = total ? round2((max * Math.min(good, total)) / total) : 0;
  return { earned, max, status: statusOf(earned, max, anyGiven), detail, good, total };
}

export function gradeExam(exam, responses) {
  const grades = exam.items.map((it) => gradeItem(it, responses[it.key]));
  const earned = round2(grades.reduce((s, g) => s + g.earned, 0));
  return { grades, earned, max: exam.maxPoints };
}

// Az 1. rész: +1 / −0,5 / 0, az összeg 0 alá nem mehet (mint a TrueFalseQuiz).
export function gradeTrueFalsePart(questions, answers) {
  let raw = 0;
  for (const q of questions) {
    const a = answers[q.id];
    if (a === undefined || a === null) continue;
    raw += a === q.answer ? 1 : -0.5;
  }
  return { raw, score: Math.max(0, raw), max: questions.length };
}

// 15 véletlen igaz-hamis a teljes bankból, egy változatcsoportból legfeljebb egy, és a 2. rész
// igaz-hamis kérdéseinek csoportjai (`excludeGroups`, a készlet `group` mezője) nélkül.
export function pickPart1(tfBank, seed, excludeGroups = []) {
  const { shuffle } = seededTools(seed ^ 0x5bd1e995);
  return pickDistinct(shuffle(tfBank), PART1_SIZE, excludeGroups);
}

// A 2. rész nyers pontja 45 pontos skálára (a nyers maximum 45 pontnak felel meg).
export function scalePart2(earned, rawMax) {
  return rawMax > 0 ? round2((earned * PART2_SCALE_MAX) / rawMax) : 0;
}

// A kari szabály: az 1. részben az egészre kerekített 8 pont alatt a 2. rész nem kezdhető el;
// megfelelt: az 1. rész min. 60%-a és a teljes ZH min. 40%-a. A teljes ZH 15 + 45 = 60 pontos:
// a 2. rész nyers pontját (p2 a p2max-ból) 45 pontra skálázzuk, és a két részt összeadjuk.
export function zhVerdict(p1, p2, p2max) {
  const gateOk = Math.round(p1) >= PART1_GATE;
  const part1Ok = p1 >= PART1_PASS_RATIO * PART1_SIZE;
  const p2Scaled = scalePart2(p2, p2max);
  const totalMax = PART1_SIZE + PART2_SCALE_MAX;
  const total = round2(p1 + p2Scaled);
  const totalOk = gateOk && total >= TOTAL_PASS_RATIO * totalMax;
  return { gateOk, part1Ok, totalOk, passed: gateOk && part1Ok && totalOk, p2Scaled, total, totalMax };
}
