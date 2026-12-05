// A feladatsor-gyakorló pontozómotorja (UI nélkül). A kérdések a src/data/feladatsor.json-ból jönnek.
//
// Válaszforma típusonként:
//   kitoltos, legordulo, behuzos, kodosszeallitas: tömb helyenként (null vagy '' = üres hely)
//   feleletvalasztos: a választott opció szövege (null = nincs válasz)
//   sorrend: az elemek listája a felhasználó sorrendjében (null = nem rendezte)
//
// Pontozás (nincs negatív pont): points × jó helyek / összes hely, 2 tizedesre kerekítve.
// Feleletválasztós: minden vagy semmi. Sorrend: a jó pozícióban álló elemek aránya.

const BLANK_TYPES = new Set(['kitoltos', 'legordulo', 'behuzos', 'kodosszeallitas']);

// A kitöltős válaszok összehasonlítási alakja. Ugyanaz, mint a build_feladatsor.py norm_answer-je:
// NFC, kisbetű, ékezetek ki, idézőjelek ki, szóközök és kötőjelek ki, záró pont ki.
// A többi írásjel számít (pl. '|' ≠ '||').
export function normalizeText(s) {
  let t = String(s ?? '').normalize('NFC').toLowerCase();
  t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  t = t.replace(/[„”"'’]/g, '');
  t = t.replace(/[\s-]/g, '');
  return t.replace(/\.$/, '');
}

export function isEmpty(v) {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

export function isTextAccepted(input, blank) {
  if (isEmpty(input)) return false;
  const n = normalizeText(input);
  const accept = blank.accept && blank.accept.length ? blank.accept : [blank.answer];
  return accept.some((a) => normalizeText(a) === n);
}

const round2 = (x) => Math.round(x * 100) / 100;

// Helyenkénti értékelés. Az azonos prompt-ú helyek (pl. Linux, Linux) egymás közt felcserélhetők:
// a csoporton belül a megadott elemek multihalmazát vetjük össze a helyes válaszokéval.
function gradeBlanks(q, response) {
  const blanks = q.blanks || [];
  const given = blanks.map((_, i) => (Array.isArray(response) ? response[i] ?? null : null));
  const parts = blanks.map((b, i) => ({ ok: false, given: given[i], correct: b.answer }));

  if (q.type === 'kitoltos') {
    blanks.forEach((b, i) => {
      parts[i].ok = isTextAccepted(given[i], b);
    });
    return parts;
  }

  const groups = new Map();
  blanks.forEach((b, i) => {
    const key = b.prompt !== undefined ? `p:${b.prompt}` : `i:${i}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  for (const idxs of groups.values()) {
    const remaining = idxs.map((i) => blanks[i].answer);
    // 1. kör: a jó elemek elfogyasztják a helyes válaszokat.
    for (const i of idxs) {
      if (isEmpty(given[i])) continue;
      const k = remaining.indexOf(given[i]);
      if (k >= 0) {
        parts[i].ok = true;
        parts[i].correct = given[i];
        remaining.splice(k, 1);
      }
    }
    // 2. kör: a rossz vagy üres helyekhez a megmaradt helyes válaszok.
    for (const i of idxs) {
      if (!parts[i].ok) parts[i].correct = remaining.shift();
    }
  }
  return parts;
}

function statusOf(earned, max, anyGiven) {
  if (!anyGiven) return 'nincs-valasz';
  if (earned >= max) return 'helyes';
  if (earned > 0) return 'reszben';
  return 'hibas';
}

export function gradeQuestion(q, response) {
  const max = q.points;

  if (BLANK_TYPES.has(q.type)) {
    const parts = gradeBlanks(q, response);
    const good = parts.filter((p) => p.ok).length;
    const earned = parts.length ? round2((max * good) / parts.length) : 0;
    const anyGiven = parts.some((p) => !isEmpty(p.given));
    return { earned, max, status: statusOf(earned, max, anyGiven), parts };
  }

  if (q.type === 'feleletvalasztos') {
    const ok = !isEmpty(response) && response === q.answer;
    const earned = ok ? max : 0;
    return {
      earned,
      max,
      status: statusOf(earned, max, !isEmpty(response)),
      parts: [{ ok, given: isEmpty(response) ? null : response, correct: q.answer }],
    };
  }

  if (q.type === 'sorrend') {
    const order = Array.isArray(response) ? response : null;
    const parts = q.answer.map((correct, i) => ({
      ok: order ? order[i] === correct : false,
      given: order ? order[i] ?? null : null,
      correct,
    }));
    const good = parts.filter((p) => p.ok).length;
    const earned = round2((max * good) / parts.length);
    return { earned, max, status: statusOf(earned, max, !!order), parts };
  }

  throw new Error(`Ismeretlen kérdéstípus: ${q.type}`);
}

// A helyes válasz a motor válaszformájában (a teszteléshez és a „mutasd a megoldást”-hoz).
export function correctResponse(q) {
  if (BLANK_TYPES.has(q.type)) return q.blanks.map((b) => b.answer);
  return q.answer;
}

export function isAnswered(q, response) {
  if (BLANK_TYPES.has(q.type)) return Array.isArray(response) && response.some((v) => !isEmpty(v));
  return !isEmpty(response);
}

// Pontszám magyar formában, 2 tizedessel: 2.25 → '2,25'.
export function formatPoints(x) {
  return x.toFixed(2).replace('.', ',');
}
