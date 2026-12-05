// Lapcsere-algoritmusok megoldói.
//
// Bemenet:
//   refs    – hivatkozási sorozat, számok tömbje, pl. [7,0,1,2,0,3,0,4,2,3]
//   frames  – keretek száma (egész)
//   options – (fifo, lru, clock) { lockSteps = 0, loadSetsRefBit = true }
//     lockSteps: tárba fagyasztás. Az i. hivatkozásnál behozott lap az i+1..i+N. hivatkozásnál
//       fagyasztott (nem lehet áldozat), de az első rá eső találatnál felenged. Ha minden keret
//       fagyasztott, a kérés kiszolgálatlan ('*'): a memória és az óramutató nem változik,
//       a rendszer a következő hivatkozásra lép. 0 = nincs fagyasztás.
//     loadSetsRefBit: (óra) betöltéskor 1 lesz-e a használt bit. A ZH-konvenció: false
//       (betöltéskor 0, csak a találat állítja 1-re).
//   Options nélkül a mostani (fagyasztás nélküli) viselkedés.
//
// Kimenet:
//   steps    – lépésenkénti állapot: { ref, fault, frames:[...], victim|null, frameIndex|null,
//              blocked, frozen:[bool keretenként, a lépés UTÁNI állapot] } (+ hand órában)
//   faults   – összes laphiba száma (a kiszolgálatlan kérések is)
//   unserved – kiszolgálatlan ('*') kérések száma
//   hits     – találatok száma

function emptyFrames(n) {
  return new Array(n).fill(null);
}

export const frameLetter = (i) => String.fromCharCode(65 + i);

// Fagyasztás-nyilvántartás keretenként: mikor töltöttük be, használták-e azóta.
function makeLocks(frameCount, lockSteps) {
  const loadedAt = new Array(frameCount).fill(-Infinity);
  const used = new Array(frameCount).fill(true);
  // fagyasztott-e az f keret a j. hivatkozás kiszolgálásakor
  const isFrozen = (f, j) => lockSteps > 0 && !used[f] && j <= loadedAt[f] + lockSteps;
  return {
    isFrozen,
    load(f, i) {
      loadedAt[f] = i;
      used[f] = false;
    },
    hit(f) {
      used[f] = true;
    },
    snapshot: (i) => Array.from({ length: frameCount }, (_, f) => isFrozen(f, i + 1)),
  };
}

function finish(algorithm, refs, steps) {
  const faults = steps.filter((s) => s.fault).length;
  const unserved = steps.filter((s) => s.blocked).length;
  return { algorithm, steps, faults, unserved, hits: refs.length - faults };
}

// ---- FIFO ----
export function fifo(refs, frameCount, options = {}) {
  const { lockSteps = 0 } = options;
  const frames = emptyFrames(frameCount);
  const locks = makeLocks(frameCount, lockSteps);
  const queue = []; // belépési sorrend (lapszámok)
  const steps = [];
  refs.forEach((ref, i) => {
    const idx = frames.indexOf(ref);
    let victim = null;
    let frameIndex = null;
    let blocked = false;
    if (idx !== -1) {
      locks.hit(idx);
    } else {
      const free = frames.indexOf(null);
      if (free !== -1) {
        frameIndex = free;
      } else {
        // a legrégebben betöltött, nem fagyasztott lap
        const qi = queue.findIndex((p) => !locks.isFrozen(frames.indexOf(p), i));
        if (qi === -1) {
          blocked = true;
        } else {
          victim = queue.splice(qi, 1)[0];
          frameIndex = frames.indexOf(victim);
        }
      }
      if (!blocked) {
        frames[frameIndex] = ref;
        locks.load(frameIndex, i);
        queue.push(ref);
      }
    }
    steps.push({ ref, fault: idx === -1, frames: [...frames], victim, frameIndex, blocked, frozen: locks.snapshot(i) });
  });
  return finish('FIFO', refs, steps);
}

// ---- LRU: Least Recently Used ----
export function lru(refs, frameCount, options = {}) {
  const { lockSteps = 0 } = options;
  const frames = emptyFrames(frameCount);
  const locks = makeLocks(frameCount, lockSteps);
  const lastUsed = new Map(); // lap -> utolsó használat indexe
  const steps = [];
  refs.forEach((ref, i) => {
    const idx = frames.indexOf(ref);
    let victim = null;
    let frameIndex = null;
    let blocked = false;
    if (idx !== -1) {
      locks.hit(idx);
    } else {
      const free = frames.indexOf(null);
      if (free !== -1) {
        frameIndex = free;
      } else {
        // a legrégebben használt, nem fagyasztott lap kiválasztása
        let oldest = Infinity;
        frames.forEach((p, f) => {
          if (locks.isFrozen(f, i)) return;
          const u = lastUsed.get(p) ?? -1;
          if (u < oldest) {
            oldest = u;
            victim = p;
            frameIndex = f;
          }
        });
        if (frameIndex === null) blocked = true;
      }
      if (!blocked) {
        frames[frameIndex] = ref;
        locks.load(frameIndex, i);
      }
    }
    if (!blocked) lastUsed.set(ref, i);
    steps.push({ ref, fault: idx === -1, frames: [...frames], victim, frameIndex, blocked, frozen: locks.snapshot(i) });
  });
  return finish('LRU', refs, steps);
}

// ---- OPT: Optimális (Bélády) – a legtávolabb hivatkozott lapot dobja ----
export function opt(refs, frameCount) {
  const frames = emptyFrames(frameCount);
  const steps = [];
  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i];
    const inMem = frames.includes(ref);
    let victim = null;
    let frameIndex = null;
    if (!inMem) {
      const free = frames.indexOf(null);
      if (free !== -1) {
        frameIndex = free;
      } else {
        // minden bent lévő laphoz megnézzük, mikor hivatkoznak rá legközelebb
        let farthest = -1;
        for (const p of frames) {
          const next = refs.indexOf(p, i + 1);
          if (next === -1) {
            victim = p; // többé nem kell -> azonnal ez az áldozat
            farthest = Infinity;
            break;
          }
          if (next > farthest) {
            farthest = next;
            victim = p;
          }
        }
        frameIndex = frames.indexOf(victim);
      }
      frames[frameIndex] = ref;
    }
    steps.push({ ref, fault: !inMem, frames: [...frames], victim, frameIndex, blocked: false, frozen: frames.map(() => false) });
  }
  return finish('OPT (optimális)', refs, steps);
}

// ---- Second Chance / Clock (óra) ----
// Körkörös lista + hivatkozás-bit. Áldozatkeresésnél a ref-bit=1 lapoknak
// második esélyt adunk (ref-bit 0-ra, mutató tovább), a ref-bit=0 lapot dobjuk.
// A fagyasztott keretet a mutató érintetlenül átugorja.
export function clock(refs, frameCount, options = {}) {
  const { lockSteps = 0, loadSetsRefBit = true } = options;
  const loadBit = loadSetsRefBit ? 1 : 0;
  const frames = emptyFrames(frameCount);
  const refBit = emptyFrames(frameCount).map(() => 0);
  const locks = makeLocks(frameCount, lockSteps);
  const steps = [];
  let hand = 0;
  refs.forEach((ref, i) => {
    const idx = frames.indexOf(ref);
    let victim = null;
    let frameIndex = null;
    let blocked = false;
    if (idx !== -1) {
      // találat -> hivatkozás-bit beállítása
      refBit[idx] = 1;
      locks.hit(idx);
    } else {
      const free = frames.indexOf(null);
      if (free !== -1) {
        frameIndex = free;
      } else if (frames.every((_, f) => locks.isFrozen(f, i))) {
        blocked = true;
      } else {
        // óramutató: keress nem fagyasztott, ref-bit=0 lapot, közben 1->0
        while (locks.isFrozen(hand, i) || refBit[hand] === 1) {
          if (!locks.isFrozen(hand, i)) refBit[hand] = 0;
          hand = (hand + 1) % frameCount;
        }
        victim = frames[hand];
        frameIndex = hand;
      }
      if (!blocked) {
        frames[frameIndex] = ref;
        refBit[frameIndex] = loadBit;
        locks.load(frameIndex, i);
        hand = (frameIndex + 1) % frameCount;
      }
    }
    steps.push({ ref, fault: idx === -1, frames: [...frames], victim, frameIndex, blocked, frozen: locks.snapshot(i), hand });
  });
  return finish('Óra (Second Chance)', refs, steps);
}

// Hivatkozásonkénti kód (a ZH „Betöltés:” sora): '-' nincs laphiba, keretbetű, '*' kiszolgálatlan.
export function actionCodes(steps) {
  return steps.map((s) => (s.blocked ? '*' : s.fault ? frameLetter(s.frameIndex) : '-'));
}

export const PAGERS = {
  fifo: { label: 'FIFO', fn: fifo, supportsLock: true },
  lru: { label: 'LRU', fn: lru, supportsLock: true },
  opt: { label: 'OPT (optimális)', fn: opt, supportsLock: false },
  clock: { label: 'Óra / Second Chance', fn: clock, supportsLock: true, hasRefBit: true },
};
