// Holtpont-detektálás erőforrás-allokációs gráffal (egypéldányos erőforrások).
//
// Modell az Ea08 (szinkronizáció) előadás "feladatmegoldás" diája alapján:
//   Minden taszk egy művelet-sorozatot hajt végre, körökben (lépésekben).
//   Művelet:  +Rx  -> megpróbálja lefoglalni az Rx erőforrást
//             -Rx  -> felszabadítja az Rx erőforrást
//             0    -> "egyéb" művelet (nop), a taszk lép egyet
//
//   Egy erőforrásból 1 példány van. Ha +Rx foglalt erőforrásra vonatkozik,
//   a taszk várakozni kezd (él: Rx -> Ti a várakozó gráfban), és a művelet
//   nem lép tovább, amíg meg nem kapja.
//
// Holtpont: ha a "ki mire vár" relációban kör alakul ki.
//
// Bemenet: taszkok tömbje, pl.
//   [{ id:'T1', ops:['+R4','+R2','+R1','-R2','+R3'] }, ...]
//
// Kimenet: { steps:[...], deadlock:boolean, deadlockTasks:[...], log:[...],
//           roundOps:[{ Ti: művelet }], lastResourceOp:{ round, task, res } | null }
//   roundOps[k]: a (k+1). körben végrehajtott vagy folyamatban lévő művelet taszkonként:
//   '+R1', '-R1', '0', 'exit' (befejeződés), '—' (már végzett).
//   lastResourceOp: az utolsó végrehajtott vagy megkezdett +R/-R (az exit nem számít).
//
// Szabályok (options.rules):
//   'egyszeru' (alap): a fenti modell; holtpontot csak előrehaladás nélküli körben keres.
//   'zh': a korábbi ZH-k szabályai (2025 ZH 11., 2024 ZH 8., 2024 I. turnus 3.): körönként
//     T1..Tn sorrendben; foglalt erőforrásnál a taszk az erőforrás FIFO-sorába áll; felszabadításkor
//     (-R vagy exit) a sor első taszkja azonnal megkapja, és ha a körben még nem volt soron, a saját
//     sorrakerülésekor már a következő utasítását hajtja végre; minden taszk utolsó művelete az exit
//     (mindent felszabadít, egy kört igényel); minden kör végén körkeresés, kör esetén a rendszer áll.
//
// Magyarázó nyomkövetés (options.trace, alapból ki): bekapcsolva minden steps[k] kiegészül:
//   events: [{ task, kind, res?, owner?, from?, released? }] a kör eseményei az `actions` sorrendjében
//     (plusz a már végzett taszkok 'done' eseménye). kind: 'acquire' (lefoglalta), 'wait' (várakozni
//     kezd; owner = a birtokos), 'waiting' (továbbra is vár; owner), 'release' (felszabadította),
//     'nop', 'exit' (released = a felszabadított erőforrások), 'granted' (ZH: azonnali átadás a sor
//     első taszkjának; from = a felszabadító), 'got' (egyszerű: a várakozó a sorrakerülésekor kapja
//     meg), 'already' (már birtokolta), 'done' (már végzett).
//   queues: { res: [taszkok] } a nem üres FIFO-sorok a kör végén (ZH), az egyszerű szabálynál null.
//   edges: [{ from, to, res }] a kör végi „ki kire vár” élek (from vár a to által birtokolt res-re).
//   cycle: a kör végi körkeresés eredménye (a kör taszkjai) vagy null.
// Kikapcsolva a kimenet változatlan (a lépésekben ezek a kulcsok nem jelennek meg).

function parseOp(op) {
  const s = op.trim();
  if (s === '0') return { kind: 'nop' };
  const m = s.match(/^([+-])\s*(R\d+|[A-Za-z]\w*)$/);
  if (!m) return { kind: 'nop', invalid: true, raw: s };
  return { kind: m[1] === '+' ? 'acquire' : 'release', res: m[2] };
}

export function parseTaskLine(line) {
  // "T1,+R4,+R2,+R1,-R2,+R3"  ->  { id:'T1', ops:[...] }
  const parts = line.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const [id, ...ops] = parts;
  return { id, ops };
}

// "Ki mire vár" -> "ki birtokolja": kör = holtpont.
// Gráf él: Ti -> Tj, ha Ti vár egy erőforrásra, amit Tj birtokol. Visszaad: a kör taszkjai vagy null.
function detectCycle(tasks, waitingFor, owner) {
  const adj = {};
  tasks.forEach((t) => (adj[t.id] = []));
  for (const t of tasks) {
    const res = waitingFor[t.id];
    if (res !== undefined && owner[res] !== undefined && owner[res] !== t.id) {
      adj[t.id].push(owner[res]);
    }
  }
  // körkeresés DFS-sel
  const color = {}; // 0 feh, 1 szürke, 2 fekete
  let cyclePath = null;
  const stack = [];
  const dfs = (u) => {
    color[u] = 1;
    stack.push(u);
    for (const v of adj[u]) {
      if (color[v] === 1) {
        const idx = stack.indexOf(v);
        cyclePath = stack.slice(idx);
        return true;
      }
      if (!color[v] && dfs(v)) return true;
    }
    stack.pop();
    color[u] = 2;
    return false;
  };
  for (const t of tasks) {
    if (!color[t.id] && dfs(t.id)) break;
  }
  return cyclePath;
}

// A felsorolás sorrendje a választólista sorrendje; a gyakorló alapértelmezése a 'zh'.
export const DEADLOCK_RULES = {
  zh: { label: 'ZH: FIFO-sor, azonnali átadás' },
  egyszeru: { label: 'Egyszerű' },
};

export function simulateDeadlock(tasks, { rules = 'egyszeru', trace = false } = {}) {
  return rules === 'zh' ? simulateZh(tasks, trace) : simulateSimple(tasks, trace);
}

// A nyomkövetés kör végi mezői (a lépés objektumának VÉGÉRE kerülnek).
function traceFields(tasks, events, waitingFor, owner, queue) {
  const edges = [];
  for (const t of tasks) {
    const res = waitingFor[t.id];
    if (res !== undefined && owner[res] !== undefined && owner[res] !== t.id) edges.push({ from: t.id, to: owner[res], res });
  }
  return {
    events,
    queues: queue
      ? Object.fromEntries(Object.entries(queue).filter(([, q]) => q.length).map(([r, q]) => [r, [...q]]))
      : null,
    edges,
    cycle: detectCycle(tasks, waitingFor, owner),
  };
}

function simulateSimple(tasks, trace = false) {
  // állapot
  const owner = {}; // erőforrás -> taszk id (ki birtokolja), vagy undefined
  const held = {}; // taszk id -> Set(erőforrások)
  const pc = {}; // taszk id -> következő művelet indexe
  const waitingFor = {}; // taszk id -> erőforrás, amire vár (vagy undefined)
  const finished = new Set();

  tasks.forEach((t) => {
    held[t.id] = new Set();
    pc[t.id] = 0;
  });

  const steps = [];
  const log = [];
  const roundOps = [];
  let lastResourceOp = null;
  let deadlock = false;
  let deadlockTasks = [];
  const maxRounds = tasks.reduce((s, t) => s + t.ops.length, 0) * 2 + 5;

  let round = 0;
  while (finished.size < tasks.length && round < maxRounds) {
    round += 1;
    const actions = [];
    const ops = {};
    let progress = false;
    const resOp = (task, res) => (lastResourceOp = { round, task, res });
    const events = trace ? [] : null;
    const ev = (e) => events && events.push(e);

    for (const t of tasks) {
      if (finished.has(t.id)) {
        ops[t.id] = '—';
        ev({ task: t.id, kind: 'done' });
        continue;
      }

      // ha vár egy erőforrásra, nézzük meg, felszabadult-e
      if (waitingFor[t.id] !== undefined) {
        const res = waitingFor[t.id];
        ops[t.id] = t.ops[pc[t.id]].trim();
        if (owner[res] === undefined) {
          owner[res] = t.id;
          held[t.id].add(res);
          waitingFor[t.id] = undefined;
          pc[t.id] += 1;
          progress = true;
          resOp(t.id, res);
          actions.push(`${t.id} megkapta ${res}`);
          ev({ task: t.id, kind: 'got', res });
        } else {
          actions.push(`${t.id} várakozik ${res}-re`);
          ev({ task: t.id, kind: 'waiting', res, owner: owner[res] });
        }
        continue;
      }

      // következő művelet
      if (pc[t.id] >= t.ops.length) {
        // kész: felszabadítja a maradékot
        ev({ task: t.id, kind: 'exit', released: [...held[t.id]] });
        for (const r of [...held[t.id]]) {
          owner[r] = undefined;
          held[t.id].delete(r);
        }
        finished.add(t.id);
        progress = true;
        ops[t.id] = 'exit';
        actions.push(`${t.id} befejeződött`);
        continue;
      }

      const op = parseOp(t.ops[pc[t.id]]);
      ops[t.id] = t.ops[pc[t.id]].trim();
      if (op.kind === 'nop') {
        pc[t.id] += 1;
        progress = true;
        actions.push(`${t.id} egyéb műveletet hajt végre`);
        ev({ task: t.id, kind: 'nop' });
      } else if (op.kind === 'release') {
        ev({ task: t.id, kind: 'release', res: op.res });
        if (held[t.id].has(op.res)) {
          owner[op.res] = undefined;
          held[t.id].delete(op.res);
        }
        pc[t.id] += 1;
        progress = true;
        resOp(t.id, op.res);
        actions.push(`${t.id} felszabadította ${op.res}`);
      } else if (op.kind === 'acquire') {
        resOp(t.id, op.res);
        if (owner[op.res] === undefined) {
          owner[op.res] = t.id;
          held[t.id].add(op.res);
          pc[t.id] += 1;
          progress = true;
          actions.push(`${t.id} lefoglalta ${op.res}`);
          ev({ task: t.id, kind: 'acquire', res: op.res });
        } else if (owner[op.res] === t.id) {
          pc[t.id] += 1;
          progress = true;
          actions.push(`${t.id} már birtokolja ${op.res}`);
          ev({ task: t.id, kind: 'already', res: op.res });
        } else {
          waitingFor[t.id] = op.res;
          actions.push(`${t.id} várakozni kezd ${op.res}-re (birtokos: ${owner[op.res]})`);
          ev({ task: t.id, kind: 'wait', res: op.res, owner: owner[op.res] });
        }
      }
    }

    const snapshot = {
      round,
      actions,
      owner: { ...owner },
      waitingFor: { ...waitingFor },
      held: Object.fromEntries(tasks.map((t) => [t.id, [...held[t.id]]])),
      finished: [...finished],
    };
    if (trace) Object.assign(snapshot, traceFields(tasks, events, waitingFor, owner, null));
    steps.push(snapshot);
    roundOps.push(ops);
    log.push(`#${round}: ${actions.join(' | ')}`);

    // holtpont-ellenőrzés: ha senki nem haladt és vannak várakozók
    if (!progress) {
      const cycle = detectCycle(tasks, waitingFor, owner);
      if (cycle && cycle.length > 0) {
        deadlock = true;
        deadlockTasks = cycle;
        log.push(`Holtpont! Körkörös várakozás: ${cycle.join(' → ')} → ${cycle[0]}`);
      } else {
        log.push('Nincs több előrehaladás (de nem kör alakú holtpont).');
      }
      break;
    }
  }

  return { steps, deadlock, deadlockTasks, log, roundOps, lastResourceOp };
}

function simulateZh(tasks, trace = false) {
  const owner = {};
  const held = {};
  const pc = {};
  const waitingFor = {};
  const queue = {}; // erőforrás -> várakozó taszkok (FIFO)
  const finished = new Set();

  tasks.forEach((t) => {
    held[t.id] = new Set();
    pc[t.id] = 0;
  });

  const steps = [];
  const log = [];
  const roundOps = [];
  let lastResourceOp = null;
  let deadlock = false;
  let deadlockTasks = [];
  const maxRounds = tasks.reduce((s, t) => s + t.ops.length + 1, 0) * 2 + 5;

  let round = 0;
  while (finished.size < tasks.length && round < maxRounds) {
    round += 1;
    const actions = [];
    const ops = {};
    let progress = false;
    const events = trace ? [] : null;
    const ev = (e) => events && events.push(e);

    // Felszabadítás: a sor első taszkja azonnal megkapja az erőforrást.
    const release = (by, res) => {
      owner[res] = undefined;
      held[by].delete(res);
      const next = (queue[res] || []).shift();
      if (next === undefined) return;
      owner[res] = next;
      held[next].add(res);
      waitingFor[next] = undefined;
      pc[next] += 1;
      actions.push(`${next} azonnal megkapta ${res}`);
      ev({ task: next, kind: 'granted', res, from: by });
    };

    for (const t of tasks) {
      if (finished.has(t.id)) {
        ops[t.id] = '—';
        ev({ task: t.id, kind: 'done' });
        continue;
      }
      if (waitingFor[t.id] !== undefined) {
        ops[t.id] = t.ops[pc[t.id]].trim();
        actions.push(`${t.id} várakozik ${waitingFor[t.id]}-re`);
        ev({ task: t.id, kind: 'waiting', res: waitingFor[t.id], owner: owner[waitingFor[t.id]] });
        continue;
      }

      progress = true;
      if (pc[t.id] >= t.ops.length) {
        ops[t.id] = 'exit';
        finished.add(t.id);
        actions.push(`${t.id} exit (mindent felszabadít)`);
        ev({ task: t.id, kind: 'exit', released: [...held[t.id]] });
        for (const r of [...held[t.id]]) release(t.id, r);
        continue;
      }

      const op = parseOp(t.ops[pc[t.id]]);
      ops[t.id] = t.ops[pc[t.id]].trim();
      if (op.kind === 'nop') {
        pc[t.id] += 1;
        actions.push(`${t.id} egyéb műveletet hajt végre`);
        ev({ task: t.id, kind: 'nop' });
      } else if (op.kind === 'release') {
        pc[t.id] += 1;
        lastResourceOp = { round, task: t.id, res: op.res };
        actions.push(`${t.id} felszabadította ${op.res}`);
        ev({ task: t.id, kind: 'release', res: op.res });
        if (held[t.id].has(op.res)) release(t.id, op.res);
      } else if (op.kind === 'acquire') {
        lastResourceOp = { round, task: t.id, res: op.res };
        if (owner[op.res] === undefined || owner[op.res] === t.id) {
          ev({ task: t.id, kind: owner[op.res] === t.id ? 'already' : 'acquire', res: op.res });
          owner[op.res] = t.id;
          held[t.id].add(op.res);
          pc[t.id] += 1;
          actions.push(`${t.id} lefoglalta ${op.res}`);
        } else {
          waitingFor[t.id] = op.res;
          (queue[op.res] ||= []).push(t.id);
          actions.push(`${t.id} várakozni kezd ${op.res}-re (birtokos: ${owner[op.res]})`);
          ev({ task: t.id, kind: 'wait', res: op.res, owner: owner[op.res] });
        }
      }
    }

    const snapshot = {
      round,
      actions,
      owner: { ...owner },
      waitingFor: { ...waitingFor },
      held: Object.fromEntries(tasks.map((t) => [t.id, [...held[t.id]]])),
      finished: [...finished],
    };
    if (trace) Object.assign(snapshot, traceFields(tasks, events, waitingFor, owner, queue));
    steps.push(snapshot);
    roundOps.push(ops);
    log.push(`#${round}: ${actions.join(' | ')}`);

    // körkeresés minden kör végén
    const cycle = detectCycle(tasks, waitingFor, owner);
    if (cycle && cycle.length > 0) {
      deadlock = true;
      deadlockTasks = cycle;
      log.push(`Holtpont! Körkörös várakozás: ${cycle.join(' → ')} → ${cycle[0]}`);
      break;
    }
    if (!progress) {
      log.push('Nincs több előrehaladás (de nem kör alakú holtpont).');
      break;
    }
  }

  return { steps, deadlock, deadlockTasks, log, roundOps, lastResourceOp };
}
