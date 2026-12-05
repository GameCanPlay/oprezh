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
// Kimenet: { steps:[...], deadlock:boolean, deadlockTasks:[...], log:[...] }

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

export function simulateDeadlock(tasks) {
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
  let deadlock = false;
  let deadlockTasks = [];
  const maxRounds = tasks.reduce((s, t) => s + t.ops.length, 0) * 2 + 5;

  const allWaitingOrDone = () =>
    tasks.every((t) => finished.has(t.id) || waitingFor[t.id] !== undefined);

  const detectCycle = () => {
    // "ki mire vár" -> "ki birtokolja": kör = holtpont
    // gráf él: Ti -> Tj, ha Ti vár egy erőforrásra, amit Tj birtokol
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
  };

  let round = 0;
  while (finished.size < tasks.length && round < maxRounds) {
    round += 1;
    const actions = [];
    let progress = false;

    for (const t of tasks) {
      if (finished.has(t.id)) continue;

      // ha vár egy erőforrásra, nézzük meg, felszabadult-e
      if (waitingFor[t.id] !== undefined) {
        const res = waitingFor[t.id];
        if (owner[res] === undefined) {
          owner[res] = t.id;
          held[t.id].add(res);
          waitingFor[t.id] = undefined;
          pc[t.id] += 1;
          progress = true;
          actions.push(`${t.id} megkapta ${res}`);
        } else {
          actions.push(`${t.id} várakozik ${res}-re`);
        }
        continue;
      }

      // következő művelet
      if (pc[t.id] >= t.ops.length) {
        // kész: felszabadítja a maradékot
        for (const r of [...held[t.id]]) {
          owner[r] = undefined;
          held[t.id].delete(r);
        }
        finished.add(t.id);
        progress = true;
        actions.push(`${t.id} befejeződött`);
        continue;
      }

      const op = parseOp(t.ops[pc[t.id]]);
      if (op.kind === 'nop') {
        pc[t.id] += 1;
        progress = true;
        actions.push(`${t.id} egyéb műveletet hajt végre`);
      } else if (op.kind === 'release') {
        if (held[t.id].has(op.res)) {
          owner[op.res] = undefined;
          held[t.id].delete(op.res);
        }
        pc[t.id] += 1;
        progress = true;
        actions.push(`${t.id} felszabadította ${op.res}`);
      } else if (op.kind === 'acquire') {
        if (owner[op.res] === undefined) {
          owner[op.res] = t.id;
          held[t.id].add(op.res);
          pc[t.id] += 1;
          progress = true;
          actions.push(`${t.id} lefoglalta ${op.res}`);
        } else if (owner[op.res] === t.id) {
          pc[t.id] += 1;
          progress = true;
          actions.push(`${t.id} már birtokolja ${op.res}`);
        } else {
          waitingFor[t.id] = op.res;
          actions.push(`${t.id} várakozni kezd ${op.res}-re (birtokos: ${owner[op.res]})`);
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
    steps.push(snapshot);
    log.push(`#${round}: ${actions.join(' | ')}`);

    // holtpont-ellenőrzés: ha senki nem haladt és vannak várakozók
    if (!progress) {
      const cycle = detectCycle();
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

  return { steps, deadlock, deadlockTasks, log };
}
