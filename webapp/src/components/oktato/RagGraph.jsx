import { useId } from 'react';

// Erőforrás-foglalási gráf (egypéldányos erőforrások) SVG-ben, a kör végi állapotra.
// Taszkok felül (kör), erőforrások alul (négyzet). Az élirány az Ea08 21. diájának jelölése:
//   foglalás: erőforrás -> birtokos taszk (vastag, folytonos nyíl),
//   kérés:    taszk -> erőforrás, amire vár (vékony, szaggatott nyíl).
// A körkörös várakozás élei piros (var(--bad)) színűek. Minden szín CSS-változóból jön (okt-rag-*).
const GAP = 90;
const PAD = 40;
const TASK_Y = 42;
const RES_Y = 168;
const R = 21; // taszk-kör sugara
const H = 17; // erőforrás-négyzet fél oldala

// Az él végpontjait a csomópontok határáig rövidítjük.
function trim(from, to, fromKind, toKind) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const cut = (kind) => (kind === 'task' ? R : H / Math.max(Math.abs(ux), Math.abs(uy)));
  const a = cut(fromKind);
  const b = cut(toKind) + 2;
  return { x1: from.x + ux * a, y1: from.y + uy * a, x2: to.x - ux * b, y2: to.y - uy * b };
}

export default function RagGraph({ tasks, resources, owner, waitingFor, cycle, finished = [] }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const n = Math.max(tasks.length, resources.length, 1);
  const width = PAD * 2 + (n - 1) * GAP;
  const height = RES_Y + H + 20;
  const xOf = (i, count) => PAD + i * GAP + ((n - count) * GAP) / 2;
  const tPos = Object.fromEntries(tasks.map((t, i) => [t, { x: xOf(i, tasks.length), y: TASK_Y }]));
  const rPos = Object.fromEntries(resources.map((r, i) => [r, { x: xOf(i, resources.length), y: RES_Y }]));

  const inCycle = new Set(cycle || []);
  const cycleRequest = (t) => inCycle.has(t);
  const cycleAssign = (res) =>
    inCycle.has(owner[res]) && [...inCycle].some((t) => waitingFor[t] === res);

  const edges = [];
  for (const res of resources) {
    const o = owner[res];
    if (o !== undefined && tPos[o]) edges.push({ kind: 'assign', key: `a-${res}`, bad: cycleAssign(res), ...trim(rPos[res], tPos[o], 'res', 'task') });
  }
  for (const t of tasks) {
    const res = waitingFor[t];
    if (res !== undefined && rPos[res]) edges.push({ kind: 'request', key: `r-${t}`, bad: cycleRequest(t), ...trim(tPos[t], rPos[res], 'task', 'res') });
  }

  const marker = (bad) => `url(#${uid}-${bad ? 'bad' : 'ok'})`;
  return (
    <div className="okt-rag">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Erőforrás-foglalási gráf">
        <defs>
          {['ok', 'bad'].map((k) => (
            <marker key={k} id={`${uid}-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className={k === 'bad' ? 'okt-rag-head-bad' : 'okt-rag-head'} />
            </marker>
          ))}
        </defs>
        {edges.map((e) => (
          <line
            key={e.key}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            className={`okt-rag-edge okt-rag-${e.kind} ${e.bad ? 'okt-rag-bad' : ''}`}
            markerEnd={marker(e.bad)}
          />
        ))}
        {tasks.map((t) => (
          <g key={t} className={`okt-rag-task ${inCycle.has(t) ? 'okt-rag-bad' : ''} ${finished.includes(t) ? 'okt-rag-done' : ''}`}>
            <circle cx={tPos[t].x} cy={tPos[t].y} r={R} />
            <text x={tPos[t].x} y={tPos[t].y} dominantBaseline="central" textAnchor="middle">
              {t}
            </text>
          </g>
        ))}
        {resources.map((r) => (
          <g key={r} className="okt-rag-res">
            <rect x={rPos[r].x - H} y={rPos[r].y - H} width={H * 2} height={H * 2} rx="3" />
            <text x={rPos[r].x} y={rPos[r].y} dominantBaseline="central" textAnchor="middle">
              {r}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
