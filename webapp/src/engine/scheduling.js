// Ütemezési algoritmusok megoldói.
//
// Taszk alakja: { id: 'T1', arrival: number, burst: number, priority?: number }
// Minden megoldó egy "timeline"-t (Gantt szeletek) és per-taszk metrikákat ad vissza.
//
// Metrikák taszkonként:
//   completion   – befejezési idő
//   turnaround   – körülfordulási idő = completion - arrival
//   waiting      – várakozási idő = turnaround - burst
//   response     – válaszidő = első futás kezdete - arrival
//
// A timeline szeletek: { id, start, end }  (az id lehet 'idle' tétlenségre).

function sortByArrivalThenId(tasks) {
  return [...tasks].sort((a, b) => a.arrival - b.arrival || cmpId(a.id, b.id));
}

function cmpId(a, b) {
  // T2 < T10 természetes sorrend, ha a prefix után szám van
  const na = parseInt(String(a).replace(/\D/g, ''), 10);
  const nb = parseInt(String(b).replace(/\D/g, ''), 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return String(a).localeCompare(String(b));
}

function mergeTimeline(slices) {
  // Szomszédos, azonos id-jú szeletek összevonása a tisztább Ganttért.
  const out = [];
  for (const s of slices) {
    const last = out[out.length - 1];
    if (last && last.id === s.id && last.end === s.start) {
      last.end = s.end;
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function computeMetrics(tasks, completion, firstStart) {
  const perTask = tasks.map((t) => {
    const c = completion[t.id];
    const turnaround = c - t.arrival;
    const waiting = turnaround - t.burst;
    const response = firstStart[t.id] - t.arrival;
    return {
      id: t.id,
      arrival: t.arrival,
      burst: t.burst,
      priority: t.priority,
      completion: c,
      turnaround,
      waiting,
      response,
    };
  });
  const n = perTask.length || 1;
  const avg = (key) => perTask.reduce((s, x) => s + x[key], 0) / n;
  return {
    perTask,
    averages: {
      waiting: avg('waiting'),
      turnaround: avg('turnaround'),
      response: avg('response'),
    },
  };
}

// ---- Magyarázó nyomkövetés (opt-in) ----
//
// Minden megoldó utolsó paramétere egy `opts` objektum; `opts.trace` esetén a visszatérési
// objektum végén megjelenik egy `trace` tömb. Trace nélkül a kimenet bájtra a régi (a `trace`
// kulcs sem szerepel benne). A nyomkövetés csak megfigyel, a döntéseket nem befolyásolja.
//
// Egy esemény (döntési időpont) alakja:
//   { time,
//     arrivals: [id],                                  – az előző esemény óta (<= time) érkezők
//     completed: [id],                                 – az előző esemény óta befejeződöttek
//     expired: [{ id, level, toLevel }],               – lejárt időszelet (toLevel: a szintlépés után)
//     preempted: [{ id, by, cpu, reason }],            – reason: 'remaining' | 'level'
//     picks: [{ cpu, id, rule, level, candidates }],   – rule: 'fcfs'|'sjf'|'srtf'|'rr'|'priority'
//                                                        candidates: [{ id, value }] (a döntési kulcs)
//     running: [{ id, remaining } | null],             – CPU-nként, a döntés után
//     queues: [[{ id, remaining }]],                   – szintenként, a döntés utáni sorrendben
//     idle: bool }
function newTracer(enabled, order) {
  if (!enabled) return null;
  const events = [];
  const seen = new Set();
  return {
    events,
    // Az előző esemény óta érkezett (<= time) taszkok, érkezés szerinti sorrendben.
    pendingArrivals(time) {
      return order.filter((t) => t.arrival <= time && !seen.has(t.id)).map((t) => t.id);
    },
    push(ev) {
      const arrivals = this.pendingArrivals(ev.time);
      arrivals.forEach((id) => seen.add(id));
      events.push({
        time: ev.time,
        arrivals,
        completed: ev.completed ?? [],
        expired: ev.expired ?? [],
        preempted: ev.preempted ?? [],
        picks: ev.picks ?? [],
        running: ev.running ?? [],
        queues: ev.queues ?? [],
        idle: !!ev.idle,
      });
    },
  };
}

const traceField = (tracer) => (tracer ? { trace: tracer.events } : {});

// ---- FCFS: First Come First Served (kooperatív) ----
export function fcfs(tasks, opts = {}) {
  const order = sortByArrivalThenId(tasks);
  const tracer = newTracer(opts.trace, order);
  const slices = [];
  const completion = {};
  const firstStart = {};
  let time = 0;
  let justCompleted = [];
  const waitingAt = (i, t) => order.slice(i).filter((x) => x.arrival <= t);
  for (let i = 0; i < order.length; i++) {
    const t = order[i];
    if (time < t.arrival) {
      tracer?.push({ time, completed: justCompleted, running: [null], queues: [[]], idle: true });
      justCompleted = [];
      slices.push({ id: 'idle', start: time, end: t.arrival });
      time = t.arrival;
    }
    if (tracer) {
      const waiting = waitingAt(i, time);
      tracer.push({
        time,
        completed: justCompleted,
        picks: [
          {
            cpu: 0,
            id: t.id,
            rule: 'fcfs',
            level: 0,
            candidates: waiting.map((x, k) => ({ id: x.id, value: k })),
          },
        ],
        running: [{ id: t.id, remaining: t.burst }],
        queues: [waiting.slice(1).map((x) => ({ id: x.id, remaining: x.burst }))],
      });
      justCompleted = [];
    }
    firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + t.burst });
    time += t.burst;
    completion[t.id] = time;
    justCompleted = [t.id];
  }
  return {
    algorithm: 'FCFS',
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- SJF: Shortest Job First (nem preemptív, kooperatív) ----
export function sjf(tasks, opts = {}) {
  const remaining = sortByArrivalThenId(tasks);
  const tracer = newTracer(opts.trace, remaining);
  const done = new Set();
  const slices = [];
  const completion = {};
  const firstStart = {};
  let time = 0;
  let justCompleted = [];
  while (done.size < remaining.length) {
    const available = remaining.filter((t) => !done.has(t.id) && t.arrival <= time);
    if (available.length === 0) {
      const next = remaining.find((t) => !done.has(t.id));
      tracer?.push({ time, completed: justCompleted, running: [null], queues: [[]], idle: true });
      justCompleted = [];
      slices.push({ id: 'idle', start: time, end: next.arrival });
      time = next.arrival;
      continue;
    }
    available.sort((a, b) => a.burst - b.burst || a.arrival - b.arrival || cmpId(a.id, b.id));
    const t = available[0];
    if (tracer) {
      tracer.push({
        time,
        completed: justCompleted,
        picks: [
          { cpu: 0, id: t.id, rule: 'sjf', level: 0, candidates: available.map((x) => ({ id: x.id, value: x.burst })) },
        ],
        running: [{ id: t.id, remaining: t.burst }],
        queues: [available.slice(1).map((x) => ({ id: x.id, remaining: x.burst }))],
      });
      justCompleted = [];
    }
    firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + t.burst });
    time += t.burst;
    completion[t.id] = time;
    done.add(t.id);
    justCompleted = [t.id];
  }
  return {
    algorithm: 'SJF',
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- SRTF: Shortest Remaining Time First (SJF preemptív változata) ----
export function srtf(tasks, opts = {}) {
  const rem = {};
  tasks.forEach((t) => (rem[t.id] = t.burst));
  const tracer = newTracer(opts.trace, sortByArrivalThenId(tasks));
  const completion = {};
  const firstStart = {};
  const slices = [];
  const total = tasks.reduce((s, t) => s + t.burst, 0);
  let time = 0;
  let doneCount = 0;
  let prevRunning = null;
  let justCompleted = [];
  const minArrival = Math.min(...tasks.map((t) => t.arrival));
  if (time < minArrival) {
    tracer?.push({ time, running: [null], queues: [[]], idle: true });
    slices.push({ id: 'idle', start: time, end: minArrival });
    time = minArrival;
  }
  while (doneCount < total) {
    const available = tasks.filter((t) => t.arrival <= time && rem[t.id] > 0);
    if (available.length === 0) {
      const future = tasks
        .filter((t) => rem[t.id] > 0)
        .sort((a, b) => a.arrival - b.arrival)[0];
      tracer?.push({ time, completed: justCompleted, running: [null], queues: [[]], idle: true });
      justCompleted = [];
      prevRunning = null;
      slices.push({ id: 'idle', start: time, end: future.arrival });
      time = future.arrival;
      continue;
    }
    available.sort((a, b) => rem[a.id] - rem[b.id] || a.arrival - b.arrival || cmpId(a.id, b.id));
    const t = available[0];
    if (tracer) {
      const isNewPick = prevRunning !== t.id;
      const preempted = isNewPick && prevRunning !== null && rem[prevRunning] > 0 ? prevRunning : null;
      if (tracer.pendingArrivals(time).length || justCompleted.length || isNewPick) {
        tracer.push({
          time,
          completed: justCompleted,
          preempted: preempted ? [{ id: preempted, by: t.id, cpu: 0, reason: 'remaining' }] : [],
          picks: isNewPick
            ? [
                {
                  cpu: 0,
                  id: t.id,
                  rule: 'srtf',
                  level: 0,
                  candidates: available.map((x) => ({ id: x.id, value: rem[x.id] })),
                },
              ]
            : [],
          running: [{ id: t.id, remaining: rem[t.id] }],
          queues: [available.slice(1).map((x) => ({ id: x.id, remaining: rem[x.id] }))],
        });
        justCompleted = [];
      }
      prevRunning = t.id;
    }
    if (firstStart[t.id] === undefined) firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + 1 });
    rem[t.id] -= 1;
    time += 1;
    doneCount += 1;
    if (rem[t.id] === 0) {
      completion[t.id] = time;
      justCompleted = [t.id];
      prevRunning = null;
    }
  }
  return {
    algorithm: 'SRTF',
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- RR: Round Robin (preemptív, időszelet) ----
export function roundRobin(tasks, quantum = 2, opts = {}) {
  const rem = {};
  tasks.forEach((t) => (rem[t.id] = t.burst));
  const completion = {};
  const firstStart = {};
  const slices = [];
  const order = sortByArrivalThenId(tasks);
  const tracer = newTracer(opts.trace, order);
  let time = 0;
  const queue = [];
  let idx = 0; // következő, még be nem sorolt (érkezés szerint rendezett) taszk
  const total = tasks.reduce((s, t) => s + t.burst, 0);
  let executed = 0;
  let justCompleted = [];
  let justExpired = [];

  const enqueueArrived = (upto) => {
    while (idx < order.length && order[idx].arrival <= upto) {
      queue.push(order[idx].id);
      idx += 1;
    }
  };

  // kezdeti tétlenség a legkorábbi érkezésig
  if (order.length && time < order[0].arrival) {
    tracer?.push({ time, running: [null], queues: [[]], idle: true });
    slices.push({ id: 'idle', start: time, end: order[0].arrival });
    time = order[0].arrival;
  }
  enqueueArrived(time);

  while (executed < total) {
    if (queue.length === 0) {
      const next = order[idx];
      tracer?.push({ time, completed: justCompleted, running: [null], queues: [[]], idle: true });
      justCompleted = [];
      justExpired = [];
      slices.push({ id: 'idle', start: time, end: next.arrival });
      time = next.arrival;
      enqueueArrived(time);
      continue;
    }
    const id = queue.shift();
    const run = Math.min(quantum, rem[id]);
    if (tracer) {
      tracer.push({
        time,
        completed: justCompleted,
        expired: justExpired,
        picks: [
          {
            cpu: 0,
            id,
            rule: 'rr',
            level: 0,
            candidates: [id, ...queue].map((x, k) => ({ id: x, value: k })),
          },
        ],
        running: [{ id, remaining: rem[id] }],
        queues: [queue.map((x) => ({ id: x, remaining: rem[x] }))],
      });
      justCompleted = [];
      justExpired = [];
    }
    if (firstStart[id] === undefined) firstStart[id] = time;
    slices.push({ id, start: time, end: time + run });
    time += run;
    rem[id] -= run;
    executed += run;
    // Az időszelet alatt érkezők előbb kerülnek a sorba, mint a most kifutó.
    enqueueArrived(time);
    if (rem[id] > 0) {
      queue.push(id);
      justExpired = [{ id, level: 0, toLevel: 0 }];
    } else {
      completion[id] = time;
      justCompleted = [id];
    }
  }
  return {
    algorithm: `RR (q=${quantum})`,
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- Prioritásos (nem preemptív). Alacsonyabb priority szám = magasabb prioritás. ----
export function priorityScheduling(tasks, opts = {}) {
  const tracer = newTracer(opts.trace, sortByArrivalThenId(tasks));
  const done = new Set();
  const slices = [];
  const completion = {};
  const firstStart = {};
  let time = 0;
  let justCompleted = [];
  while (done.size < tasks.length) {
    const available = tasks.filter((t) => !done.has(t.id) && t.arrival <= time);
    if (available.length === 0) {
      const next = sortByArrivalThenId(tasks.filter((t) => !done.has(t.id)))[0];
      tracer?.push({ time, completed: justCompleted, running: [null], queues: [[]], idle: true });
      justCompleted = [];
      slices.push({ id: 'idle', start: time, end: next.arrival });
      time = next.arrival;
      continue;
    }
    available.sort(
      (a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.arrival - b.arrival || cmpId(a.id, b.id)
    );
    const t = available[0];
    if (tracer) {
      tracer.push({
        time,
        completed: justCompleted,
        picks: [
          {
            cpu: 0,
            id: t.id,
            rule: 'priority',
            level: 0,
            candidates: available.map((x) => ({ id: x.id, value: x.priority ?? 0 })),
          },
        ],
        running: [{ id: t.id, remaining: t.burst }],
        queues: [available.slice(1).map((x) => ({ id: x.id, remaining: x.burst }))],
      });
      justCompleted = [];
    }
    firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + t.burst });
    time += t.burst;
    completion[t.id] = time;
    done.add(t.id);
    justCompleted = [t.id];
  }
  return {
    algorithm: 'Prioritásos',
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- Többszintű ütemező (statikus vagy visszacsatolt), időegységenkénti szimulációval ----
//
// config.levels: [{ policy: 'fcfs'|'rr'|'sjf'|'srtf', quantum? }, ...] – a 0. a legfontosabb szint.
// Statikus mód (feedback: false): a taszk szintje a prioritásából jön; a `highPriority` értékű
//   prioritás a 0. szint, minden más az 1.
// Visszacsatolt mód (feedback: true, MFQ): mindenki a 0. szinten indul; aki egy RR-szinten
//   elhasználja a teljes időszeletét, egy szinttel lejjebb kerül.
//
// ZH-szabályok (a korábbi ZH-k Moodle-válaszai igazolják):
//   - minden egész t-ben előbb a t-ben érkezők kerülnek a szintjük sorába (bemeneti sorrendben),
//     csak utána a megszakított vagy időszeletét lejárt taszk (a sor VÉGÉRE);
//   - magasabb szinten várakozó taszk az időegység határán megszakítja az alacsonyabb szintűt,
//     a megszakított a szintjén marad, és újra futáskor teljes időszeletet kap;
//   - `fcfs`/`rr`: a sor eleje fut; `sjf`: a legkisebb EREDETI löket (döntetlennél a sor sorrendje),
//     szinten belül nem szakít; `srtf`: a legkisebb hátralévő, a rövidebb hátralévőjű megszakít.
export function levelLabel(level) {
  const p = (level.policy || 'fcfs').toLowerCase();
  if (p === 'rr') return `RR[${level.quantum ?? 2}]`;
  return p.toUpperCase();
}

export function multilevel(tasks, config = {}, opts = {}) {
  const levels = config.levels && config.levels.length ? config.levels : [{ policy: 'fcfs' }];
  const feedback = !!config.feedback;
  const highPriority = config.highPriority ?? 0;
  const labels = levels.map(levelLabel);

  const rem = {};
  const level = {};
  const completion = {};
  const firstStart = {};
  const levelUnits = {}; // taszk -> [{start,end,level}] időegységenként
  tasks.forEach((t) => {
    rem[t.id] = t.burst;
    levelUnits[t.id] = [];
  });
  const queues = levels.map(() => []);
  const slices = [];
  const tracer = newTracer(opts.trace, sortByArrivalThenId(tasks));
  let justCompleted = [];
  let running = null;
  let used = 0;
  let done = 0;
  const maxTime = tasks.reduce((s, t) => Math.max(s, t.arrival), 0) + tasks.reduce((s, t) => s + t.burst, 0) + 1;

  const policyOf = (lv) => (levels[lv].policy || 'fcfs').toLowerCase();
  const quantumOf = (lv) => levels[lv].quantum ?? 2;
  const initialLevel = (t) => {
    if (feedback) return 0;
    if (levels.length === 1) return 0;
    return Number(t.priority ?? 0) === Number(highPriority) ? 0 : 1;
  };

  for (let time = 0; done < tasks.length && time <= maxTime; time++) {
    const trExpired = [];
    const trPreempted = [];
    const trPicks = [];

    // 1. a most érkezők a szintjük sorába
    for (const t of tasks) {
      if (t.arrival !== time) continue;
      if (t.burst <= 0) {
        completion[t.id] = time;
        firstStart[t.id] = time;
        done += 1;
        justCompleted = [...justCompleted, t.id];
        continue;
      }
      level[t.id] = initialLevel(t);
      queues[level[t.id]].push(t.id);
    }

    // 2. a futó taszk megszakítása vagy időszelet-lejárta
    if (running !== null) {
      const lv = level[running];
      const pol = policyOf(lv);
      const higherWaiting = queues.slice(0, lv).some((q) => q.length > 0);
      if (pol === 'rr' && used >= quantumOf(lv)) {
        if (feedback) level[running] = Math.min(lv + 1, levels.length - 1);
        queues[level[running]].push(running);
        trExpired.push({ id: running, level: lv, toLevel: level[running] });
        running = null;
      } else if (higherWaiting) {
        queues[lv].push(running);
        trPreempted.push({ id: running, by: null, cpu: 0, reason: 'level' });
        running = null;
      } else if (pol === 'srtf' && queues[lv].some((id) => rem[id] < rem[running])) {
        queues[lv].push(running);
        trPreempted.push({ id: running, by: null, cpu: 0, reason: 'remaining' });
        running = null;
      }
    }

    // 3. választás a legmagasabb nem üres szintről
    if (running === null) {
      const lv = queues.findIndex((q) => q.length > 0);
      if (lv !== -1) {
        const q = queues[lv];
        const pol = policyOf(lv);
        const candidates = tracer ? [...q] : null;
        let pick = 0;
        if (pol === 'sjf' || pol === 'srtf') {
          const key = (id) => (pol === 'sjf' ? tasks.find((t) => t.id === id).burst : rem[id]);
          q.forEach((id, i) => {
            if (key(id) < key(q[pick])) pick = i;
          });
        }
        running = q.splice(pick, 1)[0];
        used = 0;
        if (tracer) {
          const value = (id, i) =>
            pol === 'sjf' ? tasks.find((t) => t.id === id).burst : pol === 'srtf' ? rem[id] : i;
          trPicks.push({
            cpu: 0,
            id: running,
            rule: pol,
            level: lv,
            candidates: candidates.map((id, i) => ({ id, value: value(id, i) })),
          });
        }
      }
    }

    if (tracer) {
      for (const p of trPreempted) p.by = running;
      const happened =
        trExpired.length || trPreempted.length || trPicks.length || justCompleted.length || tracer.pendingArrivals(time).length;
      if (happened) {
        tracer.push({
          time,
          completed: justCompleted,
          expired: trExpired,
          preempted: trPreempted,
          picks: trPicks,
          running: [running === null ? null : { id: running, remaining: rem[running] }],
          queues: queues.map((q) => q.map((id) => ({ id, remaining: rem[id] }))),
          idle: running === null,
        });
        justCompleted = [];
      }
    }

    // a szintek rögzítése erre az időegységre (minden, a rendszerben lévő taszkra)
    for (const t of tasks) {
      if (level[t.id] === undefined || completion[t.id] !== undefined) continue;
      levelUnits[t.id].push({ start: time, end: time + 1, level: level[t.id] });
    }

    // 4. egy időegység végrehajtása
    if (running === null) {
      slices.push({ id: 'idle', start: time, end: time + 1 });
      continue;
    }
    if (firstStart[running] === undefined) firstStart[running] = time;
    slices.push({ id: running, start: time, end: time + 1 });
    rem[running] -= 1;
    used += 1;
    if (rem[running] === 0) {
      completion[running] = time + 1;
      done += 1;
      justCompleted = [...justCompleted, running];
      running = null;
    }
  }

  // a záró tétlenség nem része a Ganttnak
  while (slices.length && slices[slices.length - 1].id === 'idle') slices.pop();

  const levelTimeline = {};
  for (const t of tasks) {
    const merged = [];
    for (const u of levelUnits[t.id]) {
      const last = merged[merged.length - 1];
      if (last && last.level === u.level && last.end === u.start) last.end = u.end;
      else merged.push({ ...u });
    }
    levelTimeline[t.id] = merged;
  }

  return {
    algorithm: feedback ? `MFQ (${labels.join(' / ')})` : `Többszintű (${labels.join(' / ')})`,
    timeline: mergeTimeline(slices),
    levels: labels,
    levelTimeline,
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- MFQ: többszintű visszacsatolt sorok, RR[q1] / RR[q2] / FCFS ----
export function mfq(tasks, config = {}, opts = {}) {
  const quantums = config.quantums && config.quantums.length ? config.quantums : [2, 4];
  return multilevel(
    tasks,
    {
      feedback: true,
      levels: [...quantums.map((q) => ({ policy: 'rr', quantum: q })), { policy: 'fcfs' }],
    },
    opts,
  );
}

// ---- Többprocesszoros SRTF globális sorral ----
// A szabad CPU-k közül a legkisebb indexű kap taszkot (a 2. CPU csak akkor, ha az 1. foglalt);
// futó taszk nem vált processzort; az érkező taszk a leghosszabb hátralévő idejű futót szakítja
// meg, ha annak hátralévő ideje nagyobb az övénél. Döntetlennél érkezés, majd azonosító.
export function srtfMulti(tasks, cpus = 2, opts = {}) {
  const n = Math.max(1, Math.floor(cpus));
  const rem = {};
  const byId = {};
  tasks.forEach((t) => {
    rem[t.id] = t.burst;
    byId[t.id] = t;
  });
  const completion = {};
  const firstStart = {};
  const onCpu = new Array(n).fill(null);
  const cpuSlices = onCpu.map(() => []);
  const ready = [];
  const tracer = newTracer(opts.trace, sortByArrivalThenId(tasks));
  let justCompleted = [];
  let done = 0;
  const better = (a, b) => rem[a] - rem[b] || byId[a].arrival - byId[b].arrival || cmpId(a, b);
  const maxTime = tasks.reduce((s, t) => Math.max(s, t.arrival), 0) + tasks.reduce((s, t) => s + t.burst, 0) + 1;

  for (let time = 0; done < tasks.length && time <= maxTime; time++) {
    const trPreempted = [];
    for (const t of tasks) {
      if (t.arrival !== time) continue;
      if (t.burst <= 0) {
        completion[t.id] = time;
        firstStart[t.id] = time;
        done += 1;
        justCompleted = [...justCompleted, t.id];
      } else {
        ready.push(t.id);
      }
    }
    ready.sort(better);
    const beforeDecision = tracer ? [...onCpu] : null;
    const readyBefore = tracer ? [...ready] : null;
    // szabad CPU-k feltöltése, legkisebb index először
    for (let c = 0; c < n && ready.length; c++) {
      if (onCpu[c] === null) onCpu[c] = ready.shift();
    }
    // megszakítás: a legjobb várakozó kiszorítja a leghosszabb hátralévőjű futót
    while (ready.length) {
      let worst = -1;
      for (let c = 0; c < n; c++) {
        if (onCpu[c] !== null && (worst === -1 || rem[onCpu[c]] >= rem[onCpu[worst]])) worst = c;
      }
      if (worst === -1 || rem[ready[0]] >= rem[onCpu[worst]]) break;
      const preempted = onCpu[worst];
      onCpu[worst] = ready.shift();
      if (tracer) trPreempted.push({ id: preempted, by: onCpu[worst], cpu: worst, reason: 'remaining' });
      ready.push(preempted);
      ready.sort(better);
    }
    if (tracer) {
      const trPicks = [];
      for (let c = 0; c < n; c++) {
        if (onCpu[c] === null || onCpu[c] === beforeDecision[c]) continue;
        trPicks.push({
          cpu: c,
          id: onCpu[c],
          rule: 'srtf',
          level: 0,
          candidates: readyBefore.map((id) => ({ id, value: rem[id] })),
        });
      }
      const happened = trPicks.length || trPreempted.length || justCompleted.length || tracer.pendingArrivals(time).length;
      if (happened) {
        tracer.push({
          time,
          completed: justCompleted,
          preempted: trPreempted,
          picks: trPicks,
          running: onCpu.map((id) => (id === null ? null : { id, remaining: rem[id] })),
          queues: [ready.map((id) => ({ id, remaining: rem[id] }))],
          idle: onCpu.every((id) => id === null),
        });
        justCompleted = [];
      }
    }
    for (let c = 0; c < n; c++) {
      const id = onCpu[c];
      if (id === null) {
        cpuSlices[c].push({ id: 'idle', start: time, end: time + 1 });
        continue;
      }
      if (firstStart[id] === undefined) firstStart[id] = time;
      cpuSlices[c].push({ id, start: time, end: time + 1 });
      rem[id] -= 1;
      if (rem[id] === 0) {
        completion[id] = time + 1;
        done += 1;
        onCpu[c] = null;
        justCompleted = [...justCompleted, id];
      }
    }
  }

  const end = Math.max(0, ...Object.values(completion));
  const timelines = cpuSlices.map((s) => mergeTimeline(s.filter((x) => x.start < end)));
  return {
    algorithm: `SRTF (${n} CPU)`,
    timeline: timelines[0],
    timelines,
    ...computeMetrics(tasks, completion, firstStart),
    ...traceField(tracer),
  };
}

// ---- Segédfüggvények a kérdésekhez ----

// A [from, to) időablakba eső futások sorrendje (a tétlenség nélkül).
export function runSequence(timeline, from = 0, to = Infinity) {
  return timeline
    .filter((s) => s.id !== 'idle' && s.end > from && s.start < to)
    .map((s) => s.id);
}

// Válaszidő egy t időpontban érkező eseményre: t-től a taszk első, t után kezdődő
// teljes futási egységének végéig eltelt idő. A t előtt befejeződött taszknál null.
export function eventResponse(result, tasks, t) {
  const timelines = result.timelines || [result.timeline];
  const out = {};
  for (const task of tasks) {
    let best = null;
    for (const tl of timelines) {
      for (const s of tl) {
        if (s.id !== task.id || s.end <= t) continue;
        const unitStart = Math.max(s.start, t);
        if (best === null || unitStart < best) best = unitStart;
      }
    }
    out[task.id] = best === null ? null : best + 1 - t;
  }
  return out;
}

// A taszk szintjének címkéje a [time, time+1) időegységben, vagy null.
export function levelAt(result, id, time) {
  const seg = (result.levelTimeline?.[id] || []).find((x) => x.start <= time && time < x.end);
  return seg ? result.levels[seg.level] : null;
}

export const SCHEDULERS = {
  fcfs: { label: 'FCFS', fn: fcfs, needsPriority: false, needsQuantum: false },
  sjf: { label: 'SJF', fn: sjf, needsPriority: false, needsQuantum: false },
  // cpus > 1 esetén többprocesszoros SRTF globális sorral; a régi egyparaméteres hívás változatlan.
  srtf: {
    label: 'SRTF',
    fn: (tasks, cpus = 1, opts = {}) => (cpus > 1 ? srtfMulti(tasks, cpus, opts) : srtf(tasks, opts)),
    needsPriority: false,
    needsQuantum: false,
    needsCpus: true,
  },
  rr: { label: 'Round Robin', fn: roundRobin, needsPriority: false, needsQuantum: true },
  priority: { label: 'Prioritásos', fn: priorityScheduling, needsPriority: true, needsQuantum: false },
  multilevel: {
    label: 'Többszintű (statikus)',
    fn: multilevel,
    needsPriority: true,
    needsQuantum: false,
    needsLevels: true,
  },
  mfq: { label: 'MFQ (visszacsatolt sorok)', fn: mfq, needsPriority: false, needsQuantum: false, needsQuantums: true },
};

export const DEFAULT_MULTILEVEL = {
  highPriority: 1,
  levels: [{ policy: 'sjf' }, { policy: 'rr', quantum: 2 }],
};
export const DEFAULT_MFQ = { quantums: [2, 4] };

// Egységes hívás a UI-nak és az ellenőrzőnek.
// params: { quantum, cpus, config, trace } – a config a multilevel/mfq beállítása,
// a trace a magyarázó nyomkövetést kapcsolja be (az oktatófelület használja).
export function runScheduler(key, tasks, params = {}) {
  const s = SCHEDULERS[key];
  if (!s) throw new Error(`Ismeretlen ütemező: ${key}`);
  const opts = params.trace ? { trace: true } : {};
  if (s.needsQuantum) return s.fn(tasks, params.quantum ?? 2, opts);
  if (s.needsCpus) return s.fn(tasks, params.cpus ?? 1, opts);
  if (s.needsLevels) return s.fn(tasks, params.config ?? DEFAULT_MULTILEVEL, opts);
  if (s.needsQuantums) return s.fn(tasks, params.config ?? DEFAULT_MFQ, opts);
  return s.fn(tasks, opts);
}
