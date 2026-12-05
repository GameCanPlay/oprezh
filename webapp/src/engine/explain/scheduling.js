// Az ütemezési nyomkövetés (`runScheduler(..., { trace: true })`) magyar nyelvű magyarázata.
// UI-mentes: csak szöveget és adatot ad vissza, a megjelenítés az oktatófelület dolga.
//
// explainScheduling(tasks, result, { labels }) →
//   { steps: [{ time, title, lines, timeline, running, queues, levels }], final: { lines, sequence, averages } }
//
// A `timeline` a Gantt [0, time) részre vágva, CPU-nként; a `running` és `queues` a nyomkövetés
// döntés utáni állapota. A `labels` a taszkcímkéket adja (`labels[id] ?? id`), így a ZH-jelölésű
// példák is olvashatók; címke nélkül a taszkazonosítók jelennek meg.

import { runSequence } from '../scheduling.js';

const fmt = (x) => (typeof x === 'number' && !Number.isInteger(x) ? x.toFixed(2) : String(x));

// A Gantt-szeletek [0, time) részre vágva.
export function cutTimeline(timeline, time) {
  return timeline
    .filter((s) => s.start < time)
    .map((s) => ({ ...s, end: Math.min(s.end, time) }));
}

// Az adott szint időszelete a szintcímkéből (RR[4]) vagy az algoritmus nevéből (RR (q=2)).
function quantumOf(result, level) {
  const fromLevel = result.levels?.[level];
  const m = fromLevel ? /\[(\d+)\]/.exec(fromLevel) : /q=(\d+)/.exec(result.algorithm || '');
  return m ? m[1] : null;
}

// Névelő: „az” magánhangzóval kezdődő kiejtés előtt (1., 5., SJF, RR, FCFS, SRTF), egyébként „a”.
function article(word) {
  const w = String(word);
  if (/^\d/.test(w)) return /^(1|5|5\d)$/.test(w) ? 'az' : 'a';
  return /^[AEFILMNORSUXYÁÉÍÓÖŐÚÜŰ]/.test(w) ? 'az' : 'a';
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function isSrtfLike(result, level) {
  const lv = result.levels?.[level];
  return lv ? lv === 'SRTF' : (result.algorithm || '').startsWith('SRTF');
}

export function explainScheduling(tasks, result, { labels = {} } = {}) {
  const L = (id) => labels[id] ?? id;
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const trace = result.trace || [];
  const timelines = result.timelines || [result.timeline];
  const multiCpu = timelines.length > 1;
  const levelName = (lv) => result.levels?.[lv] ?? null;
  const seq = (ids) => ids.map(L).join(' ');
  const remOf = (ev, id) => {
    for (const r of ev.running) if (r && r.id === id) return r.remaining;
    for (const q of ev.queues) for (const x of q) if (x.id === id) return x.remaining;
    return null;
  };

  const steps = trace.map((ev) => {
    const lines = [];

    for (const id of ev.completed) lines.push(`${L(id)} befejeződött.`);
    for (const id of ev.arrivals) {
      const t = byId[id];
      const info = `löket ${t ? t.burst : '?'}${t?.priority !== undefined ? `, prioritás ${t.priority}` : ''}`;
      // A nem preemptív és az RR ütemezőknél esemény csak döntéskor van: a közben érkezőket
      // a saját érkezési idejükkel írjuk ki.
      if (t && t.arrival < ev.time) lines.push(`${L(id)} közben megérkezett (t=${t.arrival}, ${info}).`);
      else lines.push(`${L(id)} érkezik (${info}).`);
    }

    for (const e of ev.expired) {
      const q = quantumOf(result, e.level);
      const where = levelName(e.level) ? ` ${article(levelName(e.level))} ${levelName(e.level)} szinten` : '';
      if (e.toLevel !== e.level) {
        lines.push(
          `${L(e.id)} kihasználta a teljes időszeletét${where}${q ? ` (q=${q})` : ''}, ezért lejjebb lép ${levelName(e.toLevel)}-re, a sor végére.`,
        );
      } else {
        const queue = seq([...ev.picks.map((p) => p.id), ...(ev.queues[e.level] || []).map((x) => x.id)]);
        // RR: az időszelet alatt (vagy a végén) érkezők a kifutó taszk elé kerülnek a sorba.
        const arrivedIds = levelName(e.level) ? [] : ev.arrivals;
        const atEnd = arrivedIds.some((id) => byId[id] && byId[id].arrival === ev.time);
        const behind = arrivedIds.length
          ? `, ${atEnd ? 'az időszelet alatt vagy a végén' : 'a közben'} érkezett ${arrivedIds.map(L).join(', ')} mögé`
          : '';
        lines.push(
          `${L(e.id)} időszelete${q ? ` (q=${q})` : ''} lejárt, a sor végére kerül${behind}${queue ? ` (sor: ${queue})` : ''}.`,
        );
      }
    }

    for (const p of ev.preempted) {
      const mine = remOf(ev, p.id);
      const theirs = p.by ? remOf(ev, p.by) : null;
      if (p.reason === 'remaining' && p.by) {
        lines.push(
          `${L(p.by)} hátralévő ideje ${theirs} < ${L(p.id)} hátralévő ideje ${mine}, ezért megszakítja ${L(p.id)} futását (${L(p.id)} a sor végére kerül).`,
        );
      } else if (p.by) {
        lines.push(
          `A magasabb szinten ${L(p.by)} várakozik, ezért megszakítja ${L(p.id)} futását (${L(p.id)} a saját szintje sorának végére kerül).`,
        );
      } else {
        lines.push(`${L(p.id)} futása megszakad.`);
      }
    }

    for (const p of ev.picks) {
      const where = levelName(p.level) ? ` ${article(levelName(p.level))} ${levelName(p.level)} szintről` : '';
      const n = p.cpu + 1;
      const freedBy = multiCpu ? ev.preempted.find((x) => x.cpu === p.cpu) : null;
      const cpu = !multiCpu
        ? ''
        : freedBy
          ? `${cap(article(n))} ${n}. CPU-ról ${L(p.id)} kiszorította ${L(freedBy.id)} taszkot: `
          : `${cap(article(n))} ${n}. CPU szabad, `;
      // Több CPU-nál az ebben a lépésben már másik CPU-ra került taszk nem jelölt.
      const takenBefore = new Set(ev.picks.slice(0, ev.picks.indexOf(p)).map((x) => x.id));
      const cands = p.candidates
        .filter((c) => !takenBefore.has(c.id))
        .map((c) => `${L(c.id)} ${c.value}`)
        .join(', ');
      const push = (body) => lines.push(cpu ? cpu + body : cap(body));
      if (p.rule === 'fcfs') {
        push(`${L(p.id)} áll a sor elején${where}, ezért ő kerül a CPU-ra (sor: ${seq(p.candidates.map((c) => c.id))}).`);
      } else if (p.rule === 'rr') {
        const q = quantumOf(result, p.level);
        push(
          `${L(p.id)} áll a sor elején${where}, ezért ő kerül a CPU-ra${q ? `, legfeljebb q=${q} ideig` : ''} (sor: ${seq(p.candidates.map((c) => c.id))}).`,
        );
      } else if (p.rule === 'sjf') {
        push(`a legrövidebb löketű futásra kész taszk${where} ${L(p.id)}, ezért ő fut (löketek: ${cands}).`);
      } else if (p.rule === 'srtf') {
        push(`a legrövidebb hátralévő idejű taszk${where} ${L(p.id)}, ezért ő fut (hátralévő idők: ${cands}).`);
      } else if (p.rule === 'priority') {
        push(`a legfontosabb (legkisebb számú) prioritású taszk ${L(p.id)}, ezért ő fut (prioritások: ${cands}).`);
      } else {
        push(`${L(p.id)} kerül a CPU-ra${where}.`);
      }
    }

    // Futó taszk, amelynél most nem történt döntés (pl. érkezés után tovább fut).
    if (!ev.idle && ev.picks.length === 0) {
      for (const r of ev.running) {
        if (!r) continue;
        const first = ev.queues.flat()[0];
        if (first && isSrtfLike(result, 0)) {
          lines.push(
            `${L(first.id)} hátralévő ideje (${first.remaining}) nem kisebb ${L(r.id)} hátralévő idejénél (${r.remaining}), ezért ${L(r.id)} fut tovább.`,
          );
        } else {
          lines.push(`${L(r.id)} fut tovább (hátralévő ${r.remaining}).`);
        }
      }
    }

    if (ev.idle) lines.push('Nincs futásra kész taszk, a CPU tétlen.');

    return {
      time: ev.time,
      title: `t = ${ev.time}`,
      lines,
      timeline: timelines.map((tl) => cutTimeline(tl, ev.time)),
      running: ev.running,
      queues: ev.queues,
      levels: result.levels ?? null,
    };
  });

  const finalLines = result.perTask.map((p) => {
    const parts = [
      `körülfordulási idő = ${p.completion} − ${p.arrival} = ${p.turnaround}`,
      `várakozási idő = ${p.turnaround} − ${p.burst} = ${p.waiting}`,
      `válaszidő = ${p.response + p.arrival} − ${p.arrival} = ${p.response}`,
    ];
    return `${L(p.id)}: ${parts.join('; ')}`;
  });
  const avgLine = (key, name) => {
    const vals = result.perTask.map((p) => p[key]);
    return `Átlagos ${name}: (${vals.join(' + ')}) / ${vals.length} = ${fmt(result.averages[key])}`;
  };
  finalLines.push(avgLine('turnaround', 'körülfordulási idő'), avgLine('waiting', 'várakozási idő'), avgLine('response', 'válaszidő'));

  return {
    steps,
    final: {
      lines: finalLines,
      // CPU-nkénti futási sorrend; címke nélküli hívásnál a `runSequence` kimenete.
      sequence: timelines.map((tl) => runSequence(tl).map(L)),
      averages: result.averages,
    },
  };
}
