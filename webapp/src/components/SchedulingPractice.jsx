import { useState } from 'react';
import { SCHEDULERS } from '../engine/scheduling.js';

const COLORS = ['#4f86c6', '#e09f3e', '#9a6fb0', '#5aa469', '#d1495b', '#48a9a6', '#c05746'];

function colorFor(id, ids) {
  if (id === 'idle') return 'var(--line)';
  const idx = ids.indexOf(id);
  return COLORS[idx % COLORS.length];
}

function randomTasks() {
  const n = 3 + Math.floor(Math.random() * 2); // 3-4 taszk
  const tasks = [];
  for (let i = 0; i < n; i++) {
    tasks.push({
      id: `T${i + 1}`,
      arrival: Math.floor(Math.random() * 6),
      burst: 1 + Math.floor(Math.random() * 8),
      priority: 1 + Math.floor(Math.random() * 4),
    });
  }
  // legalább az egyik taszk 0-ban érkezzen
  tasks[0].arrival = 0;
  return tasks;
}

export default function SchedulingPractice() {
  const [tasks, setTasks] = useState(randomTasks);
  const [algo, setAlgo] = useState('fcfs');
  const [quantum, setQuantum] = useState(2);
  const [result, setResult] = useState(null);

  const scheduler = SCHEDULERS[algo];

  const update = (idx, field, val) => {
    setTasks((ts) => ts.map((t, i) => (i === idx ? { ...t, [field]: Number(val) } : t)));
    setResult(null);
  };

  const addTask = () => {
    setTasks((ts) => [...ts, { id: `T${ts.length + 1}`, arrival: 0, burst: 3, priority: 1 }]);
    setResult(null);
  };

  const removeTask = (idx) => {
    setTasks((ts) => ts.filter((_, i) => i !== idx).map((t, i) => ({ ...t, id: `T${i + 1}` })));
    setResult(null);
  };

  const solve = () => {
    const r = scheduler.needsQuantum ? scheduler.fn(tasks, quantum) : scheduler.fn(tasks);
    setResult(r);
  };

  const ids = tasks.map((t) => t.id);
  const totalTime = result ? Math.max(...result.timeline.map((s) => s.end)) : 0;

  return (
    <div className="panel">
      <h1>Ütemezés</h1>
      <p className="muted">
        Add meg a taszkokat (érkezési idő, CPU-löket, prioritás), válassz algoritmust, és nézd meg a
        Gantt-diagramot és az időjellemzőket. Alacsonyabb prioritásszám = fontosabb.
      </p>

      <div className="toolbar">
        <button className="ghost" onClick={() => { setTasks(randomTasks()); setResult(null); }}>
          🎲 Véletlen feladat
        </button>
        <button className="ghost" onClick={addTask}>
          + Taszk
        </button>
      </div>

      <table className="task-table">
        <thead>
          <tr>
            <th>Taszk</th>
            <th>Érkezés</th>
            <th>CPU-löket</th>
            {scheduler.needsPriority && <th>Prioritás</th>}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((t, i) => (
            <tr key={i}>
              <td>{t.id}</td>
              <td>
                <input type="number" min="0" value={t.arrival} onChange={(e) => update(i, 'arrival', e.target.value)} />
              </td>
              <td>
                <input type="number" min="1" value={t.burst} onChange={(e) => update(i, 'burst', e.target.value)} />
              </td>
              {scheduler.needsPriority && (
                <td>
                  <input type="number" min="0" value={t.priority} onChange={(e) => update(i, 'priority', e.target.value)} />
                </td>
              )}
              <td>
                {tasks.length > 1 && (
                  <button className="link-danger" onClick={() => removeTask(i)}>×</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="controls-row">
        <label>
          Algoritmus:{' '}
          <select value={algo} onChange={(e) => { setAlgo(e.target.value); setResult(null); }}>
            {Object.entries(SCHEDULERS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
        {scheduler.needsQuantum && (
          <label>
            Időszelet (q):{' '}
            <input type="number" min="1" value={quantum} onChange={(e) => { setQuantum(Number(e.target.value)); setResult(null); }} style={{ width: 60 }} />
          </label>
        )}
        <button className="primary" onClick={solve}>Megoldás</button>
      </div>

      {result && (
        <div className="result">
          <h3>{result.algorithm} — Gantt-diagram</h3>
          <div className="gantt">
            {result.timeline.map((s, i) => {
              const width = ((s.end - s.start) / totalTime) * 100;
              return (
                <div
                  key={i}
                  className="gantt-slice"
                  style={{ width: `${width}%`, background: colorFor(s.id, ids) }}
                  title={`${s.id}: ${s.start}–${s.end}`}
                >
                  <span className="gantt-label">{s.id === 'idle' ? '—' : s.id}</span>
                </div>
              );
            })}
          </div>
          <div className="gantt-axis">
            {result.timeline.map((s, i) => (
              <span key={i} style={{ width: `${((s.end - s.start) / totalTime) * 100}%` }}>
                {s.start}
              </span>
            ))}
            <span className="gantt-end">{totalTime}</span>
          </div>

          <h3>Időjellemzők</h3>
          <table className="metrics-table">
            <thead>
              <tr>
                <th>Taszk</th>
                <th>Érkezés</th>
                <th>Löket</th>
                <th>Befejezés</th>
                <th>Körülfordulási</th>
                <th>Várakozási</th>
                <th>Válaszidő</th>
              </tr>
            </thead>
            <tbody>
              {result.perTask.map((t) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td>{t.arrival}</td>
                  <td>{t.burst}</td>
                  <td>{t.completion}</td>
                  <td>{t.turnaround}</td>
                  <td>{t.waiting}</td>
                  <td>{t.response}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>Átlag</td>
                <td>{result.averages.turnaround.toFixed(2)}</td>
                <td>{result.averages.waiting.toFixed(2)}</td>
                <td>{result.averages.response.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
