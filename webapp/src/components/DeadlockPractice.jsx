import { useState } from 'react';
import { simulateDeadlock, parseTaskLine } from '../engine/deadlock.js';

const EXAMPLE_DEADLOCK = `T1,+R3,+R1,-R1,-R3
T2,+R1,+R2,-R2,-R1
T3,+R2,+R3,-R3,-R2`;

const EXAMPLE_SAFE = `T1,+R1,+R2,-R2,-R1
T2,+R1,+R2,-R2,-R1
T3,+R3,-R3`;

export default function DeadlockPractice() {
  const [text, setText] = useState(EXAMPLE_DEADLOCK);
  const [result, setResult] = useState(null);

  const solve = () => {
    const tasks = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map(parseTaskLine)
      .filter(Boolean);
    if (tasks.length === 0) return;
    setResult(simulateDeadlock(tasks));
  };

  return (
    <div className="panel">
      <h1>Holtpont</h1>
      <p className="muted">
        Add meg a taszkokat soronként. Formátum: <code>T1,+R3,+R1,-R1,-R3</code> — ahol{' '}
        <code>+Rx</code> erőforrás-foglalás, <code>-Rx</code> felszabadítás, <code>0</code> egyéb
        művelet. Minden erőforrásból egy példány van. A szimuláció körönként lépteti a taszkokat, és
        erőforrás-allokációs gráffal detektálja a körkörös várakozást.
      </p>

      <div className="toolbar">
        <button className="ghost" onClick={() => { setText(EXAMPLE_DEADLOCK); setResult(null); }}>
          Holtpont-példa
        </button>
        <button className="ghost" onClick={() => { setText(EXAMPLE_SAFE); setResult(null); }}>
          Biztonságos példa
        </button>
      </div>

      <textarea
        className="deadlock-input"
        value={text}
        onChange={(e) => { setText(e.target.value); setResult(null); }}
        rows={5}
        spellCheck={false}
      />
      <div className="controls-row">
        <button className="primary" onClick={solve}>Szimuláció</button>
      </div>

      {result && (
        <div className="result">
          <div className={`result-banner ${result.deadlock ? 'fail' : 'pass'}`}>
            <div className="result-score">
              {result.deadlock ? '⚠ Holtpont alakul ki' : '✓ Nincs holtpont'}
            </div>
            {result.deadlock && (
              <div>
                Körkörös várakozás: {result.deadlockTasks.join(' → ')} → {result.deadlockTasks[0]}
              </div>
            )}
          </div>

          <h3>Lépésről lépésre</h3>
          <div className="steps">
            {result.steps.map((s) => (
              <div key={s.round} className="step">
                <div className="step-round">#{s.round}</div>
                <div className="step-body">
                  <ul className="step-actions">
                    {s.actions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                  <div className="step-state">
                    <span className="muted small">Foglalások: </span>
                    {Object.entries(s.owner)
                      .filter(([, v]) => v !== undefined)
                      .map(([r, t]) => `${r}→${t}`)
                      .join(', ') || '—'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
