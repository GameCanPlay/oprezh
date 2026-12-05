// A holtpont-nyomkövetés (`simulateDeadlock(tasks, { rules, trace: true })`) magyar nyelvű
// magyarázata. UI-mentes: csak szöveget és adatot ad vissza, a megjelenítés az oktatófelület dolga.
//
// explainDeadlock(tasks, result, rules) →
//   { steps: [{ round, title, lines, ops, owner, waitingFor, held, finished, queues, edges, cycle }],
//     final: { deadlock, cycleTasks, lastResourceOp, rounds } }
//
// Egy lépés egy kör. Az `owner`, `waitingFor`, `held`, `queues`, `edges`, `cycle` a kör VÉGI állapot
// (a megoldó `steps[k]`-ja), az `ops` a körben végrehajtott vagy folyamatban lévő művelet taszkonként
// (`roundOps[k]`). A mondatok ragozás helyett névvel és zárójeles értékekkel fogalmaznak, mert a
// taszk- és erőforrásnevek toldaléka a számtól függne. A sandbox böngészőjéből hiányzó nyílglifa
// helyett az élek `->` jelöléssel szerepelnek.

// „az R1”, „a T2”: a névelő a név kiejtett első hangja szerint.
const art = (name) => ('AEFILMNORSUX'.includes(String(name).charAt(0).toUpperCase()) ? 'az' : 'a');
const the = (name) => `${art(name)} ${name}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs) => xs.join(', ');

export function explainDeadlock(tasks, result, rules = 'egyszeru') {
  const zh = rules === 'zh';
  const order = Object.fromEntries(tasks.map((t, i) => [t.id, i]));
  const opOf = (k, id) => (result.roundOps[k] || {})[id];

  const steps = result.steps.map((step, k) => {
    const lines = [];
    const events = step.events || [];
    const last = k === result.steps.length - 1;

    for (const e of events) {
      const op = opOf(k, e.task);
      switch (e.kind) {
        case 'acquire':
          lines.push(`${e.task}: ${op}, ${the(e.res)} szabad, ${e.task} lefoglalja.`);
          break;
        case 'already':
          lines.push(`${e.task}: ${op}, ezt az erőforrást ${e.task} már birtokolja, a művelet azonnal teljesül.`);
          break;
        case 'wait':
          lines.push(
            zh
              ? `${e.task}: ${op}, de ${the(e.res)} foglalt (birtokos: ${e.owner}), ezért ${e.task} blokkolódik, és beáll ${the(e.res)} FIFO-sorába (sor: ${list(queueUntil(events, e, result.steps[k - 1]?.queues?.[e.res] ?? []))}).`
              : `${e.task}: ${op}, de ${the(e.res)} foglalt (birtokos: ${e.owner}), ezért ${e.task} várakozni kezd.`,
          );
          break;
        case 'waiting':
          lines.push(`${e.task} továbbra is vár ${the(e.res)} erőforrásra (birtokos: ${e.owner}), a ${op} utasítás folyamatban van.`);
          break;
        case 'got':
          lines.push(`${e.task} sorra kerül: ${the(e.res)} közben felszabadult, ${e.task} megkapja, a várakozó ${op} utasítás teljesül.`);
          break;
        case 'release':
          lines.push(`${e.task}: ${op}, ${e.task} felszabadítja ${the(e.res)} erőforrást.`);
          break;
        case 'granted': {
          const notYet = order[e.task] > order[e.from];
          lines.push(
            `${cap(the(e.res))} sorának első taszkja, ${e.task} azonnal megkapja (${e.from} adta át). ` +
              (notYet
                ? `${e.task} ebben a körben még nem volt soron, ezért a saját sorrakerülésekor már a következő utasítását hajtja végre.`
                : `${e.task} ebben a körben már sorra került (várakozott), ezért a következő körben a következő utasításával folytatja.`),
          );
          break;
        }
        case 'nop':
          lines.push(`${e.task}: 0, egyéb művelet, nincs erőforrásművelet.`);
          break;
        case 'exit':
          lines.push(
            e.released.length
              ? `${e.task}: exit, minden utasítása lefutott; felszabadítja a birtokolt erőforrásokat (${list(e.released)}).`
              : `${e.task}: exit, minden utasítása lefutott; nem birtokol erőforrást.`,
          );
          break;
        case 'done':
          lines.push(`${e.task} már befejeződött.`);
          break;
        default:
          break;
      }
    }

    const edges = step.edges || [];
    lines.push(
      edges.length
        ? `Ki kire vár a kör végén: ${list(edges.map((x) => `${x.from} -> ${x.to} (${x.res})`))}.`
        : 'A kör végén senki nem vár foglalt erőforrásra.',
    );
    const cycle = step.cycle || null;
    if (cycle) {
      const path = [...cycle, cycle[0]].join(' -> ');
      if (zh || (last && result.deadlock)) {
        lines.push(`Körkeresés: ${path} kör, tehát holtpont alakult ki; a rendszer leáll.`);
      } else {
        lines.push(
          `Körkeresés: ${path} kör, de ebben a körben volt előrehaladás; az egyszerű szabály csak akkor jelez holtpontot, ha egy taszk sem haladt.`,
        );
      }
    } else if (edges.length) {
      lines.push('Körkeresés: nincs kör, nincs holtpont.');
    }
    if (last && !result.deadlock) {
      lines.push(
        step.finished.length === tasks.length
          ? 'Minden taszk befejeződött, holtpont nem alakult ki.'
          : 'Nincs több előrehaladás, de kör sem alakult ki.',
      );
    }

    return {
      round: step.round,
      title: `${step.round}. kör`,
      lines,
      ops: result.roundOps[k] || {},
      owner: step.owner,
      waitingFor: step.waitingFor,
      held: step.held,
      finished: step.finished,
      queues: step.queues ?? null,
      edges,
      cycle,
    };
  });

  return {
    steps,
    final: {
      deadlock: result.deadlock,
      cycleTasks: result.deadlock ? [...result.deadlockTasks] : [],
      lastResourceOp: result.lastResourceOp,
      rounds: result.steps.length,
    },
  };
}

// A ZH FIFO-sor tartalma közvetlenül a `wait` esemény után: a kör végi sorból nem olvasható ki
// (közben átadás is történhetett), ezért a kör eseményeiből és az előző kör végi sorból számoljuk.
function queueUntil(events, target, before) {
  const q = [...before];
  for (const e of events) {
    if (e.res !== target.res) continue;
    if (e.kind === 'wait') q.push(e.task);
    if (e.kind === 'granted') q.shift();
    if (e === target) break;
  }
  return q;
}
