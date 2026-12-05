// Lapcsere-algoritmusok megoldói.
//
// Bemenet:
//   refs   – hivatkozási sorozat, számok tömbje, pl. [7,0,1,2,0,3,0,4,2,3]
//   frames – keretek száma (egész)
//
// Kimenet:
//   steps  – lépésenkénti állapot: { ref, fault, frames:[...], victim|null, note }
//   faults – összes laphiba száma
//   hits   – találatok száma

function emptyFrames(n) {
  return new Array(n).fill(null);
}

// ---- FIFO ----
export function fifo(refs, frameCount) {
  const frames = emptyFrames(frameCount);
  const queue = []; // belépési sorrend (lapszámok)
  const steps = [];
  let faults = 0;
  for (const ref of refs) {
    const inMem = frames.includes(ref);
    let victim = null;
    if (!inMem) {
      faults += 1;
      const free = frames.indexOf(null);
      if (free !== -1) {
        frames[free] = ref;
      } else {
        victim = queue.shift();
        const vi = frames.indexOf(victim);
        frames[vi] = ref;
      }
      queue.push(ref);
    }
    steps.push({ ref, fault: !inMem, frames: [...frames], victim });
  }
  return { algorithm: 'FIFO', steps, faults, hits: refs.length - faults };
}

// ---- LRU: Least Recently Used ----
export function lru(refs, frameCount) {
  const frames = emptyFrames(frameCount);
  const lastUsed = new Map(); // lap -> utolsó használat indexe
  const steps = [];
  let faults = 0;
  refs.forEach((ref, i) => {
    const inMem = frames.includes(ref);
    let victim = null;
    if (!inMem) {
      faults += 1;
      const free = frames.indexOf(null);
      if (free !== -1) {
        frames[free] = ref;
      } else {
        // a legrégebben használt lap kiválasztása
        let oldest = Infinity;
        for (const p of frames) {
          const u = lastUsed.get(p) ?? -1;
          if (u < oldest) {
            oldest = u;
            victim = p;
          }
        }
        frames[frames.indexOf(victim)] = ref;
      }
    }
    lastUsed.set(ref, i);
    steps.push({ ref, fault: !inMem, frames: [...frames], victim });
  });
  return { algorithm: 'LRU', steps, faults, hits: refs.length - faults };
}

// ---- OPT: Optimális (Bélády) – a legtávolabb hivatkozott lapot dobja ----
export function opt(refs, frameCount) {
  const frames = emptyFrames(frameCount);
  const steps = [];
  let faults = 0;
  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i];
    const inMem = frames.includes(ref);
    let victim = null;
    if (!inMem) {
      faults += 1;
      const free = frames.indexOf(null);
      if (free !== -1) {
        frames[free] = ref;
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
        frames[frames.indexOf(victim)] = ref;
      }
    }
    steps.push({ ref, fault: !inMem, frames: [...frames], victim });
  }
  return { algorithm: 'OPT (optimális)', steps, faults, hits: refs.length - faults };
}

// ---- Second Chance / Clock (óra) ----
// Körkörös lista + hivatkozás-bit. Áldozatkeresésnél a ref-bit=1 lapoknak
// második esélyt adunk (ref-bit 0-ra, mutató tovább), a ref-bit=0 lapot dobjuk.
export function clock(refs, frameCount) {
  const frames = emptyFrames(frameCount);
  const refBit = emptyFrames(frameCount).map(() => 0);
  const steps = [];
  let hand = 0;
  let faults = 0;
  for (const ref of refs) {
    const idx = frames.indexOf(ref);
    let victim = null;
    if (idx !== -1) {
      // találat -> hivatkozás-bit beállítása
      refBit[idx] = 1;
      steps.push({ ref, fault: false, frames: [...frames], victim, hand });
      continue;
    }
    faults += 1;
    const free = frames.indexOf(null);
    if (free !== -1) {
      frames[free] = ref;
      refBit[free] = 1;
      hand = (free + 1) % frameCount;
    } else {
      // óramutató: keress ref-bit=0 lapot, közben 1->0
      while (refBit[hand] === 1) {
        refBit[hand] = 0;
        hand = (hand + 1) % frameCount;
      }
      victim = frames[hand];
      frames[hand] = ref;
      refBit[hand] = 1;
      hand = (hand + 1) % frameCount;
    }
    steps.push({ ref, fault: true, frames: [...frames], victim, hand });
  }
  return { algorithm: 'Óra (Second Chance)', steps, faults, hits: refs.length - faults };
}

export const PAGERS = {
  fifo: { label: 'FIFO', fn: fifo },
  lru: { label: 'LRU', fn: lru },
  opt: { label: 'OPT (optimális)', fn: opt },
  clock: { label: 'Óra / Second Chance', fn: clock },
};
