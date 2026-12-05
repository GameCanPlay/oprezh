// Laptábla-feladatok motorja, UI nélkül: a laptábla, a diszk blokk leíró és a kerettábla
// (Ea06, 20–21. dia; ZH 2. rész) elemzése, a kérdések helyes válasza, egymondatos indoklás,
// az ábra belső ellentmondásainak keresése és egy seedelt feladatgenerátor.
//
// Ábra-séma (ugyanez a feladatsor.json `figureData` mezőjében):
//   { pages:  [{ page, frame, valid, device, block }],   // frame/device/block lehet null
//     frames: [{ frame, state: 'szabad'|'foglalt', acc, dirty }],
//     vaddr?: { page, offset } }
//
// ZH-konvenciók: a valid bit dönt. I → a lap a keret oszlopban álló keretben van; N esetén a keret
// oszlop értéke elavult. N + swap → a háttértáron; N + ZF → még sehol (hivatkozáskor kinullázott
// keretet kap); N + más eszköz (az előadásban sda1) → fill-from-text, a lap a háttértáron (a
// programfájlban) van. Üres eszközű N sor és teljesen üres sor: az ábra alapján nem egyértelmű,
// ezekre nincs válasz (a válaszfüggvény hibát dob).

export const LOCATION_DISK = 'a háttértáron';
export const LOCATION_NOWHERE = 'még sehol';
export const ACTION_NONE = 'Nem kell semmit tennie, a lap a memóriában van.';
export const ACTION_LOAD = 'Betölt egy adott lapot egy szabad keretbe.';
export const ACTION_ZERO = 'Lefoglal egy szabad keretet, és kinullázza.';
export const SOURCES = ['nem kell betölteni', 'swap', 'zero-fill', 'fill-from-text'];
export const OWNER_OTHER = 'egy másik taszk lapja';
export const OWNER_NONE = 'senki (szabad keret)';

// Határozott névelő számnév előtt: „az 1.”, „az 5.”, „az 50–59.”, „az 500–599.”, különben „a”.
export function az(n) {
  const x = Number(n);
  return x === 1 || x === 5 || (x >= 50 && x <= 59) || (x >= 500 && x <= 599) ? 'az' : 'a';
}
const Az = (n) => (az(n) === 'az' ? 'Az' : 'A');

export const frameText = (frame) => `${az(frame)} ${frame}. keretben`;
export const pageOwnerText = (page) => `a taszk ${page}. lapja`;

const hasDevice = (p) => p.device !== null && p.device !== undefined && String(p.device).trim() !== '';
const isNull = (v) => v === null || v === undefined;

// Egy laptábla-sor fajtája: 'memory' | 'swap' | 'zero' | 'text' | 'unknown' | 'empty'.
export function pageKind(p) {
  if (!p) return 'empty';
  if (!p.valid && isNull(p.frame) && !hasDevice(p) && isNull(p.block)) return 'empty';
  if (p.valid) return isNull(p.frame) ? 'unknown' : 'memory';
  if (!hasDevice(p)) return 'unknown';
  if (p.device === 'swap') return 'swap';
  if (p.device === 'ZF') return 'zero';
  return 'text';
}

// Laponként a fajta, keretenként a rá mutató lapok (pointers) és a benne lévő, valid lapok (residents).
export function analyzeFigure(fig) {
  const pages = new Map();
  for (const p of fig.pages) pages.set(p.page, { ...p, kind: pageKind(p) });
  const frames = new Map();
  for (const f of fig.frames) frames.set(f.frame, { ...f, pointers: [], residents: [] });
  for (const p of pages.values()) {
    const f = isNull(p.frame) ? null : frames.get(p.frame);
    if (!f) continue;
    f.pointers.push(p.page);
    if (p.kind === 'memory') f.residents.push(p.page);
  }
  const devices = [...new Set(fig.pages.filter(hasDevice).map((p) => p.device))];
  return { figure: fig, pages, frames, vaddr: fig.vaddr ?? null, devices };
}

function knownPage(a, n) {
  const p = a.pages.get(Number(n));
  if (!p) throw new Error(`Az ábrán nincs ${n}. lap.`);
  if (p.kind === 'unknown' || p.kind === 'empty') {
    throw new Error(`${Az(n)} ${n}. lap helye az ábra alapján nem egyértelmű (${p.kind === 'empty' ? 'üres sor' : 'nincs eszköz'}).`);
  }
  return p;
}

function knownFrame(a, n) {
  const f = a.frames.get(Number(n));
  if (!f) throw new Error(`A kerettáblában nincs ${n}. keret.`);
  return f;
}

// Kérdéstípusonként: (elemzés, kérdés) → helyes válasz. A kérdés `page` vagy `frame` mezője adja a sort.
export const LAPTABLA_ANSWERS = {
  pageLocation(a, q) {
    const p = knownPage(a, q.page);
    if (p.kind === 'memory') return frameText(p.frame);
    return p.kind === 'zero' ? LOCATION_NOWHERE : LOCATION_DISK;
  },
  pageFault(a, q) {
    return knownPage(a, q.page).kind !== 'memory';
  },
  loadAction(a, q) {
    const p = knownPage(a, q.page);
    if (p.kind === 'memory') return ACTION_NONE;
    return p.kind === 'zero' ? ACTION_ZERO : ACTION_LOAD;
  },
  loadSource(a, q) {
    const kind = knownPage(a, q.page).kind;
    return { memory: SOURCES[0], swap: SOURCES[1], zero: SOURCES[2], text: SOURCES[3] }[kind];
  },
  diskLocation(a, q) {
    const p = knownPage(a, q.page);
    return { device: p.device, block: p.block };
  },
  physAddr(a) {
    if (!a.vaddr) throw new Error('Az ábrán nincs virtuális cím.');
    const p = knownPage(a, a.vaddr.page);
    if (p.kind !== 'memory') throw new Error(`${Az(p.page)} ${p.page}. lap nincs a memóriában (laphiba), nincs fizikai cím.`);
    return { frame: p.frame, offset: a.vaddr.offset };
  },
  frameOwner(a, q) {
    const f = knownFrame(a, q.frame);
    if (f.residents.length) return pageOwnerText(f.residents[0]);
    return f.state === 'foglalt' ? OWNER_OTHER : OWNER_NONE;
  },
  frameUsers(a, q) {
    return knownFrame(a, q.frame).acc;
  },
  frameWriteBack(a, q) {
    return Boolean(knownFrame(a, q.frame).dirty);
  },
};

// A lap sorának értelmezése egy tagmondatban (a mondat eleje, nagy kezdőbetűvel).
function describePage(p) {
  const head = `${Az(p.page)} ${p.page}. lap valid bitje`;
  const stale = isNull(p.frame) ? '' : ` (a keret oszlopban álló ${p.frame} elavult)`;
  if (p.kind === 'memory') return `${head} I, tehát a lap a keret oszlopban álló ${p.frame}. keretben van`;
  if (p.kind === 'swap') return `${head} N${stale}, a diszk blokk leíró szerint a lap a swap ${p.block}. blokkjában, a háttértáron van`;
  if (p.kind === 'zero') return `${head} N, az eszköz ZF (zero-fill): a lapnak még nincs tartalma, tehát még sehol sincs`;
  return `${head} N${stale}, az eszköz ${p.device} (fill-from-text): a lap a háttértáron, a programfájlban van (${p.device}, ${p.block}. blokk)`;
}

// Egymondatos magyar indoklás egy kérdés helyes válaszához.
export function explain(fig, q) {
  const a = analyzeFigure(fig);
  switch (q.type) {
    case 'pageLocation':
      return `${describePage(knownPage(a, q.page))}.`;
    case 'pageFault': {
      const p = knownPage(a, q.page);
      return `${describePage(p)}, ezért ${p.kind === 'memory' ? 'nincs laphiba' : 'a hivatkozás laphibát okoz'}.`;
    }
    case 'loadAction': {
      const p = knownPage(a, q.page);
      const tail = p.kind === 'memory' ? 'nem kell semmit tennie'
        : p.kind === 'zero' ? 'a memóriakezelő lefoglal egy szabad keretet, és kinullázza'
          : 'a memóriakezelő betölti a lapot egy szabad keretbe';
      return `${describePage(p)}, ezért ${tail}.`;
    }
    case 'loadSource': {
      const p = knownPage(a, q.page);
      return `${describePage(p)}, ezért a betöltés forrása: ${LAPTABLA_ANSWERS.loadSource(a, q)}.`;
    }
    case 'diskLocation': {
      const p = knownPage(a, q.page);
      return `A diszk blokk leíróban ${az(p.page)} ${p.page}. lap sorában az eszköz ${p.device ?? '(üres)'}, a blokk ${p.block ?? '(nincs)'}.`;
    }
    case 'physAddr': {
      const { frame, offset } = LAPTABLA_ANSWERS.physAddr(a, q);
      return `A virtuális cím lapszáma ${a.vaddr.page}, ennek a laptábla-sora valid (I) és ${az(frame)} ${frame}. keretre mutat, ez a fizikai cím kezdőcíme; az eltolás (${offset}) változatlan.`;
    }
    case 'frameOwner': {
      const f = knownFrame(a, q.frame);
      const stale = f.pointers.filter((n) => !f.residents.includes(n));
      const staleText = stale.length ? ` (${stale.map((n) => `${az(n)} ${n}.`).join(', ')} lap is erre mutat, de N, tehát elavult)` : '';
      if (f.residents.length) return `A taszk ${f.residents[0]}. lapja valid (I), és ${az(f.frame)} ${f.frame}. keretre mutat${staleText}.`;
      if (f.state === 'foglalt') return `${Az(f.frame)} ${f.frame}. keret foglalt, de a taszk egyetlen valid lapja sem mutat rá${staleText}, tehát egy másik taszk lapja van benne.`;
      return `${Az(f.frame)} ${f.frame}. keret állapota szabad, nincs benne lap${staleText}.`;
    }
    case 'frameUsers': {
      const f = knownFrame(a, q.frame);
      return `A kerettábla acc oszlopa adja, hány taszk használja a keretet: ${az(f.frame)} ${f.frame}. keretnél ${f.acc}.`;
    }
    case 'frameWriteBack': {
      const f = knownFrame(a, q.frame);
      return f.dirty
        ? `${Az(f.frame)} ${f.frame}. keret dirty bitje 1: a tartalma módosult, felszabadítás előtt ki kell írni.`
        : `${Az(f.frame)} ${f.frame}. keret dirty bitje 0: a tartalma nem módosult, nem kell kiírni.`;
    }
    default:
      return '';
  }
}

// Az ábra belső ellentmondásai (üres lista = rendben).
export function checkFigure(fig) {
  const errs = [];
  const dup = (list) => list.filter((x, i) => list.indexOf(x) !== i);
  for (const n of new Set(dup(fig.pages.map((p) => p.page)))) errs.push(`ismétlődő lap: ${n}`);
  for (const n of new Set(dup(fig.frames.map((f) => f.frame)))) errs.push(`ismétlődő keret: ${n}`);
  const frames = new Map(fig.frames.map((f) => [f.frame, f]));
  for (const p of fig.pages) {
    if (!p.valid) continue;
    if (isNull(p.frame)) errs.push(`a ${p.page}. lap valid, de nincs kerete`);
    else if (!frames.has(p.frame)) errs.push(`a ${p.page}. lap valid, de a ${p.frame}. keret nincs a kerettáblában`);
    else if (frames.get(p.frame).state === 'szabad') errs.push(`a ${p.page}. lap valid, de a ${p.frame}. keret szabad`);
  }
  for (const f of fig.frames) {
    if (f.state === 'szabad' && (f.acc !== 0 || f.dirty)) errs.push(`a ${f.frame}. keret szabad, de acc ${f.acc}, dirty ${f.dirty ? 1 : 0}`);
    if (f.state === 'foglalt' && f.acc === 0) errs.push(`a ${f.frame}. keret foglalt, de acc 0`);
  }
  return errs;
}

// Kis, determinisztikus álvéletlen-generátor: ugyanaz a seed ugyanazt a sorozatot adja.
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Véletlen ZH-szerű feladat: { figure, questions }. 8–9 lap (2–3 memóriában, 2–3 kiírt, 1–2 ZF,
// 1–2 fill-from-text), 6–8 keret (10–69, növekvő), legalább 2 szabad és legalább 1 másik taszké;
// 70%-ban virtuális cím egy memóriában lévő lapra. Üres és nem egyértelmű sor nincs.
export function generateTask(seed) {
  const rnd = mulberry32(seed);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const sample = (arr, n) => shuffle(arr).slice(0, n);

  let counts;
  let total;
  do {
    counts = { memory: int(2, 3), swap: int(2, 3), zero: int(1, 2), text: int(1, 2) };
    total = counts.memory + counts.swap + counts.zero + counts.text;
  } while (total < 8 || total > 9);

  const frameNums = sample(range(10, 69), int(6, 8)).sort((x, y) => x - y);
  const memFrames = sample(frameNums, counts.memory);
  const rest = frameNums.filter((f) => !memFrames.includes(f));
  const otherFrames = sample(rest, int(1, rest.length - 2));
  const swapBlocks = sample(range(1, 40), counts.memory + counts.swap);
  const kinds = shuffle(Object.entries(counts).flatMap(([k, n]) => Array(n).fill(k)));
  const staleFrame = () => (rnd() < 0.5 ? null : int(10, 69));

  let mi = 0;
  let bi = 0;
  const pages = kinds.map((kind, i) => {
    const page = i + 1;
    if (kind === 'memory') return { page, frame: memFrames[mi++], valid: true, device: 'swap', block: swapBlocks[bi++] };
    if (kind === 'swap') return { page, frame: staleFrame(), valid: false, device: 'swap', block: swapBlocks[bi++] };
    if (kind === 'zero') return { page, frame: null, valid: false, device: 'ZF', block: null };
    return { page, frame: staleFrame(), valid: false, device: 'sda1', block: int(1, 40) };
  });
  const frames = frameNums.map((frame) =>
    memFrames.includes(frame) || otherFrames.includes(frame)
      ? { frame, state: 'foglalt', acc: int(1, 2), dirty: rnd() < 0.5 }
      : { frame, state: 'szabad', acc: 0, dirty: false },
  );
  const memPages = pages.filter((p) => p.valid).map((p) => p.page);
  const figure = { pages, frames };
  if (rnd() < 0.7) figure.vaddr = { page: pick(memPages), offset: int(0, 999) };

  const allPages = pages.map((p) => p.page);
  const otherPages = allPages.filter((n) => !memPages.includes(n));
  const diskPages = pages.filter((p) => !p.valid && (p.device === 'swap' || p.device === 'sda1')).map((p) => p.page);

  const locQ = (n) => {
    const p = pages[n - 1];
    const choices = [...(isNull(p.frame) ? [] : [frameText(p.frame)]), LOCATION_DISK, LOCATION_NOWHERE];
    return { id: `loc-${n}`, type: 'pageLocation', page: n, prompt: `Hol van a taszk ${n}. lapja?`, choices };
  };
  const ownerQ = (f) => {
    const pointers = pages.filter((p) => p.frame === f).map((p) => p.page);
    const extra = pick(allPages.filter((n) => !pointers.includes(n)));
    const choices = [...[...pointers, extra].sort((x, y) => x - y).map(pageOwnerText), OWNER_OTHER, OWNER_NONE];
    return { id: `owner-${f}`, type: 'frameOwner', frame: f, prompt: `Kinek a lapja van ${frameText(f)}?`, choices };
  };

  const questions = [locQ(pick(memPages)), locQ(pick(otherPages))];
  // A laphiba-kérdés mindig benne van (a ZH egyik alapkérdése). Virtuális címnél a fizikai cím
  // kérdése a keretre vonatkozó utolsó kérdés helyére lép, így legfeljebb 8 kérdés lesz.
  const nfault = pick(allPages);
  questions.push({ id: `fault-${nfault}`, type: 'pageFault', page: nfault, prompt: `Laphibát okoz-e, ha a taszk ${az(nfault)} ${nfault}. lapjára hivatkozik?` });
  const na = pick(allPages);
  questions.push({
    id: `action-${na}`, type: 'loadAction', page: na,
    prompt: `Mit csinál a memóriakezelő, amikor ${az(na)} ${na}. lapra hivatkozik a taszk?`,
    choices: [ACTION_LOAD, ACTION_ZERO, ACTION_NONE],
  });
  const ns = pick(allPages);
  questions.push({
    id: `source-${ns}`, type: 'loadSource', page: ns,
    prompt: `Honnan tölti be a memóriakezelő ${az(ns)} ${ns}. lapot, amikor hivatkozik rá a taszk?`,
    choices: [...SOURCES],
  });
  const nd = pick(diskPages);
  questions.push({ id: `disk-${nd}`, type: 'diskLocation', page: nd, prompt: `Hol található a háttértáron a taszk ${nd}. lapja (eszköz, blokk)?` });
  if (figure.vaddr) {
    questions.push({ id: 'phys', type: 'physAddr', prompt: 'Mi a fenti virtuális címhez tartozó fizikai cím (kezdőcím, eltolás)?' });
  }
  questions.push(ownerQ(pick(frameNums)));
  if (!figure.vaddr) {
    const nf = pick(frameNums);
    questions.push(
      rnd() < 0.5
        ? { id: `users-${nf}`, type: 'frameUsers', frame: nf, prompt: `Hány taszk használja ${az(nf)} ${nf}. keretet?` }
        : { id: `dirty-${nf}`, type: 'frameWriteBack', frame: nf, prompt: `Ki kell-e írni ${az(nf)} ${nf}. keret tartalmát a háttértárra, mielőtt felszabadul?` },
    );
  }
  return { figure, questions };
}

// Az Ea06 (memóriakezelés) 21. diájának ábrája: „Példa az adatszerkezetekre”.
export const EA06_EXAMPLE = {
  pages: [
    { page: 1, frame: 43, valid: false, device: 'sda1', block: 5 },
    { page: 2, frame: 43, valid: true, device: 'swap', block: 3 },
    { page: 3, frame: null, valid: false, device: 'sda1', block: 6 },
    { page: 4, frame: null, valid: false, device: 'ZF', block: null },
    { page: 5, frame: 57, valid: false, device: 'swap', block: 36 },
    { page: 6, frame: 36, valid: false, device: 'swap', block: 13 },
    { page: 7, frame: null, valid: false, device: null, block: null },
    { page: 8, frame: null, valid: false, device: null, block: null },
  ],
  frames: [
    { frame: 36, state: 'szabad', acc: 0, dirty: false },
    { frame: 43, state: 'foglalt', acc: 1, dirty: false },
    { frame: 57, state: 'foglalt', acc: 2, dirty: true },
  ],
  vaddr: { page: 2, offset: 489 },
};
