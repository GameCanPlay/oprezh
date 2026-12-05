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

// ---- FCFS: First Come First Served (kooperatív) ----
export function fcfs(tasks) {
  const order = sortByArrivalThenId(tasks);
  const slices = [];
  const completion = {};
  const firstStart = {};
  let time = 0;
  for (const t of order) {
    if (time < t.arrival) {
      slices.push({ id: 'idle', start: time, end: t.arrival });
      time = t.arrival;
    }
    firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + t.burst });
    time += t.burst;
    completion[t.id] = time;
  }
  return { algorithm: 'FCFS', timeline: mergeTimeline(slices), ...computeMetrics(tasks, completion, firstStart) };
}

// ---- SJF: Shortest Job First (nem preemptív, kooperatív) ----
export function sjf(tasks) {
  const remaining = sortByArrivalThenId(tasks);
  const done = new Set();
  const slices = [];
  const completion = {};
  const firstStart = {};
  let time = 0;
  while (done.size < remaining.length) {
    const available = remaining.filter((t) => !done.has(t.id) && t.arrival <= time);
    if (available.length === 0) {
      const next = remaining.find((t) => !done.has(t.id));
      slices.push({ id: 'idle', start: time, end: next.arrival });
      time = next.arrival;
      continue;
    }
    available.sort((a, b) => a.burst - b.burst || a.arrival - b.arrival || cmpId(a.id, b.id));
    const t = available[0];
    firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + t.burst });
    time += t.burst;
    completion[t.id] = time;
    done.add(t.id);
  }
  return { algorithm: 'SJF', timeline: mergeTimeline(slices), ...computeMetrics(tasks, completion, firstStart) };
}

// ---- SRTF: Shortest Remaining Time First (SJF preemptív változata) ----
export function srtf(tasks) {
  const rem = {};
  tasks.forEach((t) => (rem[t.id] = t.burst));
  const completion = {};
  const firstStart = {};
  const slices = [];
  const total = tasks.reduce((s, t) => s + t.burst, 0);
  let time = 0;
  let doneCount = 0;
  const minArrival = Math.min(...tasks.map((t) => t.arrival));
  if (time < minArrival) {
    slices.push({ id: 'idle', start: time, end: minArrival });
    time = minArrival;
  }
  while (doneCount < total) {
    const available = tasks.filter((t) => t.arrival <= time && rem[t.id] > 0);
    if (available.length === 0) {
      const future = tasks
        .filter((t) => rem[t.id] > 0)
        .sort((a, b) => a.arrival - b.arrival)[0];
      slices.push({ id: 'idle', start: time, end: future.arrival });
      time = future.arrival;
      continue;
    }
    available.sort((a, b) => rem[a.id] - rem[b.id] || a.arrival - b.arrival || cmpId(a.id, b.id));
    const t = available[0];
    if (firstStart[t.id] === undefined) firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + 1 });
    rem[t.id] -= 1;
    time += 1;
    doneCount += 1;
    if (rem[t.id] === 0) completion[t.id] = time;
  }
  return { algorithm: 'SRTF', timeline: mergeTimeline(slices), ...computeMetrics(tasks, completion, firstStart) };
}

// ---- RR: Round Robin (preemptív, időszelet) ----
export function roundRobin(tasks, quantum = 2) {
  const rem = {};
  tasks.forEach((t) => (rem[t.id] = t.burst));
  const completion = {};
  const firstStart = {};
  const slices = [];
  const order = sortByArrivalThenId(tasks);
  let time = 0;
  const queue = [];
  let idx = 0; // következő, még be nem sorolt (érkezés szerint rendezett) taszk
  const total = tasks.reduce((s, t) => s + t.burst, 0);
  let executed = 0;

  const enqueueArrived = (upto) => {
    while (idx < order.length && order[idx].arrival <= upto) {
      queue.push(order[idx].id);
      idx += 1;
    }
  };

  // kezdeti tétlenség a legkorábbi érkezésig
  if (order.length && time < order[0].arrival) {
    slices.push({ id: 'idle', start: time, end: order[0].arrival });
    time = order[0].arrival;
  }
  enqueueArrived(time);

  while (executed < total) {
    if (queue.length === 0) {
      const next = order[idx];
      slices.push({ id: 'idle', start: time, end: next.arrival });
      time = next.arrival;
      enqueueArrived(time);
      continue;
    }
    const id = queue.shift();
    const run = Math.min(quantum, rem[id]);
    if (firstStart[id] === undefined) firstStart[id] = time;
    slices.push({ id, start: time, end: time + run });
    time += run;
    rem[id] -= run;
    executed += run;
    // Az időszelet alatt érkezők előbb kerülnek a sorba, mint a most kifutó.
    enqueueArrived(time);
    if (rem[id] > 0) {
      queue.push(id);
    } else {
      completion[id] = time;
    }
  }
  return {
    algorithm: `RR (q=${quantum})`,
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
  };
}

// ---- Prioritásos (nem preemptív). Alacsonyabb priority szám = magasabb prioritás. ----
export function priorityScheduling(tasks) {
  const done = new Set();
  const slices = [];
  const completion = {};
  const firstStart = {};
  let time = 0;
  while (done.size < tasks.length) {
    const available = tasks.filter((t) => !done.has(t.id) && t.arrival <= time);
    if (available.length === 0) {
      const next = sortByArrivalThenId(tasks.filter((t) => !done.has(t.id)))[0];
      slices.push({ id: 'idle', start: time, end: next.arrival });
      time = next.arrival;
      continue;
    }
    available.sort(
      (a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.arrival - b.arrival || cmpId(a.id, b.id)
    );
    const t = available[0];
    firstStart[t.id] = time;
    slices.push({ id: t.id, start: time, end: time + t.burst });
    time += t.burst;
    completion[t.id] = time;
    done.add(t.id);
  }
  return {
    algorithm: 'Prioritásos',
    timeline: mergeTimeline(slices),
    ...computeMetrics(tasks, completion, firstStart),
  };
}

export const SCHEDULERS = {
  fcfs: { label: 'FCFS', fn: fcfs, needsPriority: false, needsQuantum: false },
  sjf: { label: 'SJF', fn: sjf, needsPriority: false, needsQuantum: false },
  srtf: { label: 'SRTF', fn: srtf, needsPriority: false, needsQuantum: false },
  rr: { label: 'Round Robin', fn: roundRobin, needsPriority: false, needsQuantum: true },
  priority: { label: 'Prioritásos', fn: priorityScheduling, needsPriority: true, needsQuantum: false },
};
