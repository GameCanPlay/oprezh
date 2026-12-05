// A lapcsere-nyomkövetés (`fifo/lru/opt/clock(refs, frames, { ..., trace: true })`) magyar nyelvű
// magyarázata. UI-mentes: csak szöveget és adatot ad vissza, a megjelenítés az oktatófelület dolga.
//
// explainPaging(refs, frames, result) →
//   { steps: [{ i, title, lines, frames, code, frozen, fault, blocked, frameIndex, bits?, hand? }],
//     final: { codes, faults, unserved } }
//
// Egy lépés egy hivatkozás. A `frames` és a `frozen` a hivatkozás kiszolgálása UTÁNI állapot (a
// megoldó `steps[i]`-je), a `code` a ZH „Betöltés:” sorának eleme (`actionCodes`). Óránál a `bits` a
// kiszolgálás utáni használt bitek, a `hand` a mutató helye.

import { actionCodes, frameLetter } from '../paging.js';

// ---- Magyar névelő és toldalék számokhoz, betűkhöz ----
// „az” magánhangzóval kezdődő kiejtésnél: 1 (egy), 5, 50–59 (öt…); betűk: A, E, F, …
const artNum = (n) => (n === 1 || /^5/.test(String(n)) ? 'az' : 'a');
const artLetter = (l) => ('AEFILMNORSUX'.includes(l) ? 'az' : 'a');
// A „-es/-as/-os/-ös” toldalék az utolsó kiejtett számnév szerint.
function numSuffix(n) {
  if (n === 0) return 's';
  const last = n % 10;
  if (last !== 0) return { 1: 'es', 2: 'es', 3: 'as', 4: 'es', 5: 'ös', 6: 'os', 7: 'es', 8: 'as', 9: 'es' }[last];
  const tens = Math.floor(n / 10) % 10;
  if (tens !== 0) return { 1: 'es', 2: 'as', 3: 'as', 4: 'es', 5: 'es', 6: 'as', 7: 'es', 8: 'as', 9: 'es' }[tens];
  return 'as'; // száz, …
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const page = (p) => `${artNum(p)} ${p}-${numSuffix(p)} lap`; // „a 7-es lap”, „az 1-es lap”
const bare = (p) => `${p}-${numSuffix(p)}`; // „7-es”
const frame = (f) => `${artLetter(frameLetter(f))} ${frameLetter(f)} keret`; // „az A keret”
const nth = (i) => `${artNum(i + 1)} ${i + 1}.`; // 0-s index → „a 3.”

export function explainPaging(refs, frameCount, result) {
  const trace = result.trace || [];
  const codes = actionCodes(result.steps);
  const loadedAt = new Array(frameCount).fill(null); // keret -> melyik hivatkozáskor töltöttük be
  const frozenWhy = (f) =>
    loadedAt[f] === null
      ? `${frame(f)} fagyasztott`
      : `${frame(f)} fagyasztott (${nth(loadedAt[f])} hivatkozáskor töltöttük be, azóta nem használták)`;

  const steps = trace.map((ev, i) => {
    const step = result.steps[i];
    const lines = [];
    const p = ev.ref;

    if (ev.hit) {
      lines.push(`${cap(page(p))} bent van ${frame(ev.frame)}ben: találat, nincs laphiba (kód: -).`);
      if (ev.rule === 'lru') lines.push(`LRU: ${page(p)} utolsó használata mostantól ${nth(i)} hivatkozás.`);
      if (ev.rule === 'clock') {
        lines.push(
          ev.bitsBefore[ev.frame] === 1
            ? `Óra: ${frame(ev.frame)} használt bitje már 1 volt, az is marad; a mutató nem mozdul.`
            : `Óra: ${frame(ev.frame)} használt bitje 0-ról 1-re áll; a mutató nem mozdul.`,
        );
      }
      if (ev.frozenBefore[ev.frame]) {
        lines.push(`Ez az első találat ${frame(ev.frame)}re a betöltés óta, ezért feloldja a fagyasztását.`);
      }
    } else if (ev.free) {
      lines.push(`${cap(page(p))} nincs bent: laphiba.`);
      lines.push(`Van szabad keret: ${frame(ev.frame)}; ide töltjük be (kód: ${codes[i]}).`);
      if (ev.rule === 'clock') lines.push(clockAfter(ev));
    } else {
      lines.push(`${cap(page(p))} nincs bent: laphiba, és nincs szabad keret.`);
      lines.push(...victimLines(ev, frozenWhy));
      if (ev.blocked) {
        lines.push(
          `Minden keret fagyasztott, ezért a kérés nem szolgálható ki (kód: *): a memória${ev.rule === 'clock' ? ' és a mutató' : ''} nem változik, a rendszer a következő hivatkozásra lép.`,
        );
      } else {
        lines.push(`Áldozat: ${page(ev.victim)} ${frame(ev.frame)}ből; a helyére ${page(p)} kerül (kód: ${codes[i]}).`);
        if (ev.rule === 'clock') lines.push(clockAfter(ev));
      }
    }

    if (!ev.hit && !ev.blocked) loadedAt[ev.frame] = i;
    const frozenAfter = step.frozen.map((z, f) => (z ? frameLetter(f) : null)).filter(Boolean);
    if (frozenAfter.length) lines.push(`Fagyasztott keret a lépés után: ${frozenAfter.join(', ')}.`);

    return {
      i,
      title: `${i + 1}. hivatkozás: ${bare(p)} lap`,
      lines,
      frames: step.frames,
      code: codes[i],
      frozen: step.frozen,
      fault: step.fault,
      blocked: step.blocked,
      frameIndex: step.frameIndex,
      ...(ev.rule === 'clock' ? { bits: ev.bitsAfter, hand: ev.handAfter } : {}),
    };
  });

  return { steps, final: { codes, faults: result.faults, unserved: result.unserved } };
}

const clockAfter = (ev) =>
  `Óra: a betöltött lap használt bitje ${ev.bitsAfter[ev.frame]}; a mutató ${frame(ev.handAfter)}re lép.`;

// Az áldozatválasztás indoklása (laphiba, nincs szabad keret).
function victimLines(ev, frozenWhy) {
  const lines = [];
  const skip = (c) => `${cap(page(c.page))} nem lehet áldozat: ${frozenWhy(c.frame)}, átugorjuk.`;
  if (ev.rule === 'fifo') {
    lines.push(
      `FIFO: a betöltési sorrend (a legrégebbi elöl): ${ev.candidates.map((c) => `${c.page} (${frameLetter(c.frame)})`).join(', ')}.`,
    );
    for (const c of ev.candidates) {
      if (ev.frozenBefore[c.frame]) {
        lines.push(skip(c));
        continue;
      }
      lines.push(`A legrégebben betöltött, nem fagyasztott lap: ${page(c.page)}, ő az áldozat.`);
      break;
    }
  } else if (ev.rule === 'lru') {
    lines.push(
      `LRU: az utolsó használatok (hivatkozás sorszáma): ${ev.candidates
        .map((c) => `${c.page} (${frameLetter(c.frame)}): ${c.lastUsed + 1}.`)
        .join(', ')}`,
    );
    for (const c of ev.candidates) if (ev.frozenBefore[c.frame]) lines.push(skip(c));
    if (!ev.blocked) {
      const v = ev.candidates.find((c) => c.frame === ev.frame);
      lines.push(
        `A legrégebben használt, nem fagyasztott lap: ${page(v.page)} (utoljára ${nth(v.lastUsed)} hivatkozáskor), ő az áldozat.`,
      );
    }
  } else if (ev.rule === 'opt') {
    lines.push(
      `OPT: a bent lévő lapok következő használata: ${ev.candidates
        .map((c) => `${c.page} (${frameLetter(c.frame)}): ${c.nextUse === null ? 'soha többé' : `${c.nextUse + 1}. hivatkozás`}`)
        .join(', ')}.`,
    );
    const v = ev.candidates.find((c) => c.frame === ev.frame);
    const never = ev.candidates.filter((c) => c.nextUse === null);
    if (v.nextUse === null) {
      lines.push(
        never.length > 1
          ? `Több lapra sem hivatkozunk többé; közülük az első keretben lévő, ${page(v.page)} az áldozat.`
          : `${cap(page(v.page))}ra soha többé nem hivatkozunk, ő az áldozat.`,
      );
    } else {
      lines.push(`${cap(page(v.page))}ra hivatkozunk a legkésőbb (${nth(v.nextUse)} hivatkozás), ő az áldozat.`);
    }
  } else if (ev.rule === 'clock') {
    if (ev.blocked) {
      lines.push(`Óra: a mutató ${frame(ev.handBefore)}en áll, de minden keret fagyasztott.`);
    } else {
      lines.push(
        `Óra: a mutató ${frame(ev.handBefore)}en áll; a használt bitek: ${ev.bitsBefore
          .map((b, f) => `${frameLetter(f)}=${b}`)
          .join(', ')}.`,
      );
      for (const s of ev.scan) {
        const where = `${frameLetter(s.frame)} (${bare(s.page)} lap)`;
        if (s.action === 'skipFrozen') lines.push(`${where}: fagyasztott, a mutató érintetlenül átugorja.`);
        else if (s.action === 'clear') lines.push(`${where}: a bit 1, ezért 0-ra állítjuk (újabb esély), a mutató továbblép.`);
        else lines.push(`${where}: a bit 0, ő az áldozat.`);
      }
    }
  }
  return lines;
}
