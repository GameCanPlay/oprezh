import { useEffect, useState } from 'react';
import { DEADLOCK_RULES } from '../engine/deadlock.js';
import {
  solveSample,
  answerFor,
  compareAnswer,
  defaultQuestions,
  deadlockTasks,
  toTaskLine,
  formatValue,
  LAST_OP_LABELS,
} from '../engine/answers.js';
import samplesData from '../data/samples.json';
import { ModeToggle, SamplePicker, SampleInfo, CheckSummary, FieldVerdict, MoodleEntries } from './PracticeShared.jsx';

const SAMPLES = samplesData.deadlock;

const EXAMPLE_DEADLOCK = `T1,+R3,+R1,-R1,-R3
T2,+R1,+R2,-R2,-R1
T3,+R2,+R3,-R3,-R2`;

const EXAMPLE_SAFE = `T1,+R1,+R2,-R2,-R1
T2,+R1,+R2,-R2,-R1
T3,+R3,-R3`;

const textLines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

// A művelet megjelenítése: a 0 (egyéb) műveletet a Moodle 'noop'-nak írja.
const opLabel = (op) => (op === '0' ? '0 (noop)' : op);

function formatLastOp(v) {
  if (!v || v.round === null || v.round === undefined) return 'nincs erőforrásművelet';
  return `${v.round}. kör, ${v.task}, ${v.res}`;
}

function formatAnswer(q, v) {
  if (q.type === 'lastResourceOp') return formatLastOp(v);
  if (q.type === 'roundOps') return Object.entries(v).map(([t, op]) => `${t}: ${opLabel(op)}`).join(', ');
  if (q.type === 'deadlockTasks') return v.length ? v.join(', ') : 'nincs holtpont';
  return formatValue(v);
}

function cellClass(f) {
  return `field-cell ${f && !f.skipped ? (f.ok ? 'is-ok' : 'is-bad') : ''}`;
}

export function DeadlockQuestion({ q, tasks, resources, value, onChange, fields, round, onRound }) {
  const fieldOf = (key) => fields?.find((f) => f.key === key);
  if (q.type === 'roundOps') {
    const v = value || {};
    return (
      <>
        {onRound && (
          <label className="round-picker">
            Kör:{' '}
            <input type="number" min="1" value={round} onChange={(e) => onRound(Math.max(1, Number(e.target.value) || 1))} style={{ width: 64 }} />
          </label>
        )}
        <div className="field-grid">
          {tasks.map((t) => {
            const f = fieldOf(t.id);
            const choices = [...new Set(t.ops.map((o) => o.trim()))];
            return (
              <label key={t.id} className={cellClass(f)}>
                <span className="field-name">{t.id}:</span>
                <select value={v[t.id] ?? ''} onChange={(e) => onChange({ ...v, [t.id]: e.target.value })}>
                  <option value="">?</option>
                  {choices.map((c) => (
                    <option key={c} value={c}>{opLabel(c)}</option>
                  ))}
                  <option value="exit">exit</option>
                  <option value="—">— (már végzett)</option>
                </select>
                <FieldVerdict field={f && !f.skipped && !f.ok ? { ...f, expected: opLabel(f.expected) } : f} />
              </label>
            );
          })}
        </div>
      </>
    );
  }
  if (q.type === 'deadlock') {
    const f = fieldOf('all');
    return (
      <div className="field-grid">
        <label className={cellClass(f)}>
          <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
            <option value="">?</option>
            <option value="Igen">Igen</option>
            <option value="Nem">Nem</option>
          </select>
          <FieldVerdict field={f} />
        </label>
      </div>
    );
  }
  if (q.type === 'deadlockTasks') {
    const f = fieldOf('all');
    const v = value || [];
    return (
      <div className="field-grid">
        <div className={cellClass(f)}>
          {tasks.map((t) => (
            <label key={t.id} className="check-label">
              <input
                type="checkbox"
                checked={v.includes(t.id)}
                onChange={(e) => onChange(e.target.checked ? [...v, t.id] : v.filter((x) => x !== t.id))}
              />
              {t.id}
            </label>
          ))}
          {f && f.skipped && <span className="field-skip">nincs megadva</span>}
          {f && !f.skipped && (f.ok ? <span className="field-ok">✓</span> : (
            <span className="field-bad">✗ <span className="field-expected">helyes: {f.expected.length ? f.expected.join(', ') : 'egyik sem'}</span></span>
          ))}
        </div>
      </div>
    );
  }
  if (q.type === 'lastResourceOp') {
    const v = value || {};
    const set = (k, x) => onChange({ ...v, [k]: x });
    const fr = fieldOf('round');
    const ft = fieldOf('task');
    const fs = fieldOf('res');
    return (
      <div className="field-grid">
        <label className={cellClass(fr)}>
          Kör:{' '}
          <input type="number" min="1" value={v.round ?? ''} onChange={(e) => set('round', e.target.value)} style={{ width: 64 }} />
          <FieldVerdict field={fr} />
        </label>
        <label className={cellClass(ft)}>
          Taszk:{' '}
          <select value={v.task ?? ''} onChange={(e) => set('task', e.target.value)}>
            <option value="">?</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>{t.id}</option>
            ))}
          </select>
          <FieldVerdict field={ft} />
        </label>
        <label className={cellClass(fs)}>
          Erőforrás:{' '}
          <select value={v.res ?? ''} onChange={(e) => set('res', e.target.value)}>
            <option value="">?</option>
            {resources.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <FieldVerdict field={fs} />
        </label>
      </div>
    );
  }
  return null;
}

export default function DeadlockPractice({ params }) {
  const [text, setText] = useState(EXAMPLE_DEADLOCK);
  // A gyakorló a ZH-ra készít, ezért a ZH-szabályok az alapértelmezettek.
  const [rules, setRules] = useState('zh');
  const [solved, setSolved] = useState(false);
  const [mode, setMode] = useState('solution');
  const [sampleId, setSampleId] = useState('');
  const [modified, setModified] = useState(false);
  const [round, setRound] = useState(3);
  const [answers, setAnswers] = useState({});
  const [checks, setChecks] = useState(null);
  const [showSolution, setShowSolution] = useState(false);

  const sample = SAMPLES.find((s) => s.id === sampleId) || null;
  const useSampleQuestions = sample && !modified;
  const current = useSampleQuestions ? sample : { rules, tasks: textLines(text) };
  const tasks = deadlockTasks(current);
  const resources = [...new Set(tasks.flatMap((t) => t.ops.map((o) => o.trim().replace(/^[+-]\s*/, '')).filter((r) => r !== '0')))].sort(
    (a, b) => a.localeCompare(b, undefined, { numeric: true }),
  );
  // A kör-választó a roundOps kérdés körét állítja (a mintánál is, alapból a ZH 3. köre).
  const baseQuestions = useSampleQuestions ? sample.questions : defaultQuestions('deadlock');
  const questions = baseQuestions.map((q) => (q.type === 'roundOps' ? { ...q, round } : q));
  const moodleApplies = (q) => {
    if (!useSampleQuestions) return false;
    const orig = sample.questions.find((x) => x.id === q.id);
    return q.type !== 'roundOps' || orig.round === round;
  };
  const result = tasks.length ? solveSample('deadlock', current) : null;

  const resetOutputs = () => {
    setSolved(false);
    setChecks(null);
    setShowSolution(false);
  };

  const changed = () => {
    resetOutputs();
    if (sampleId) setModified(true);
  };

  const loadText = (t) => {
    setText(t);
    setSampleId('');
    setModified(false);
    setAnswers({});
    resetOutputs();
  };

  const loadSample = (id) => {
    setSampleId(id);
    setModified(false);
    setAnswers({});
    resetOutputs();
    const s = SAMPLES.find((x) => x.id === id);
    if (!s) return;
    setText(s.tasks.map(toTaskLine).join('\n'));
    setRules(s.rules || 'egyszeru');
    setRound(s.questions.find((q) => q.type === 'roundOps')?.round ?? 3);
  };

  // Az oktatófelületről (vagy más nézetből) kapott előtöltés, csak mountkor.
  useEffect(() => {
    if (!params) return;
    if (params.sampleId) {
      loadSample(params.sampleId);
    } else if (params.preset) {
      const p = params.preset;
      setSampleId('');
      setModified(false);
      setAnswers({});
      resetOutputs();
      setText(p.tasks.map(toTaskLine).join('\n'));
      setRules(p.rules || 'egyszeru');
    }
    if (params.mode) setMode(params.mode);
  }, []);

  const check = () => {
    if (!result) return;
    const out = {};
    for (const q of questions) out[q.id] = compareAnswer(q, answerFor('deadlock', current, q, result), answers[q.id]);
    setChecks(out);
  };

  const setAnswer = (id, v) => {
    setAnswers((a) => ({ ...a, [id]: v }));
    setChecks(null);
  };

  const allFields = checks ? Object.values(checks).flat() : [];
  const showResult = result && (mode === 'solution' ? solved : showSolution);

  return (
    <div className="panel">
      <h1>Holtpont</h1>
      <p className="muted">
        Add meg a taszkokat soronként. Formátum: <code>T1,+R3,+R1,-R1,-R3</code> — ahol{' '}
        <code>+Rx</code> erőforrás-foglalás, <code>-Rx</code> felszabadítás, <code>0</code> egyéb
        művelet. Minden erőforrásból egy példány van. A szimuláció körönként lépteti a taszkokat, és
        erőforrás-allokációs gráffal detektálja a körkörös várakozást. „Oldd meg magad” módban te adod
        meg egy kör műveleteit, a holtpontot és az utolsó erőforrásműveletet, az app ellenőrzi.
      </p>

      <div className="controls-row">
        <ModeToggle mode={mode} onChange={(m) => { setMode(m); setChecks(null); setShowSolution(false); }} />
        <SamplePicker samples={SAMPLES} value={sampleId} onChange={loadSample} />
      </div>

      <SampleInfo sample={sample} modified={modified} />

      <div className="toolbar">
        <button className="ghost" onClick={() => loadText(EXAMPLE_DEADLOCK)}>
          Holtpont-példa
        </button>
        <button className="ghost" onClick={() => loadText(EXAMPLE_SAFE)}>
          Biztonságos példa
        </button>
      </div>

      <textarea
        className="deadlock-input"
        value={text}
        onChange={(e) => { setText(e.target.value); changed(); }}
        rows={5}
        spellCheck={false}
      />
      <div className="controls-row">
        <label>
          Szabályok:{' '}
          <select value={rules} onChange={(e) => { setRules(e.target.value); changed(); }}>
            {Object.entries(DEADLOCK_RULES).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
        {mode === 'solution' && <button className="primary" onClick={() => setSolved(tasks.length > 0)}>Szimuláció</button>}
      </div>
      <p className="muted small">
        {rules === 'zh'
          ? 'ZH-szabályok: a foglalt erőforrásra váró taszk FIFO-sorba áll; felszabaduláskor a sor első taszkja azonnal megkapja, és ha a körben még nem volt soron, már a következő utasítását hajtja végre. Minden taszk utolsó művelete az exit (mindent felszabadít), a körkeresés minden kör végén fut.'
          : 'Egyszerű szabályok: a várakozó taszk a saját sorrakerülésekor kapja meg a felszabadult erőforrást; holtpontot az a kör jelez, amelyben egy taszk sem haladt.'}
      </p>

      {mode === 'practice' && (
        <div className="practice">
          {questions.map((q) => (
            <div key={q.id} className="question-block">
              <div className="question-prompt">
                {q.type === 'roundOps' ? `A taszkok melyik utasításának végrehajtása történt meg (vagy volt folyamatban) a(z) ${round}. körben?` : q.prompt}
              </div>
              {tasks.length > 0 && (
                <DeadlockQuestion
                  q={q}
                  tasks={tasks}
                  resources={resources}
                  value={answers[q.id]}
                  onChange={(v) => setAnswer(q.id, v)}
                  fields={checks?.[q.id]}
                  round={round}
                  onRound={(r) => { setRound(r); setAnswer(q.id, {}); }}
                />
              )}
            </div>
          ))}
          <div className="controls-row">
            <button className="primary" onClick={check}>Ellenőrzés</button>
            {checks && !showSolution && (
              <button className="ghost" onClick={() => setShowSolution(true)}>Megoldás megmutatása</button>
            )}
          </div>
          {checks && <CheckSummary fields={allFields} />}
        </div>
      )}

      {showResult && (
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

          {(useSampleQuestions || mode === 'practice') && (
            <>
              <h3>{useSampleQuestions ? 'A ZH-kérdések helyes válasza' : 'A kérdések helyes válasza'}</h3>
              <div className="review">
                {questions.map((q) => {
                  const exp = answerFor('deadlock', current, q, result);
                  return (
                    <div key={q.id} className="review-item">
                      <div className="review-statement">
                        {q.type === 'roundOps' ? `Műveletek a(z) ${round}. körben` : q.prompt}
                      </div>
                      <div className="review-answer">
                        <strong>{formatAnswer(q, exp)}</strong>
                      </div>
                      {moodleApplies(q) && <MoodleEntries question={q} expected={exp} labels={LAST_OP_LABELS} />}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <h3>Lépésről lépésre</h3>
          <div className="steps">
            {result.steps.map((s, i) => (
              <div key={s.round} className="step">
                <div className="step-round">#{s.round}</div>
                <div className="step-body">
                  <div className="step-ops">
                    {Object.entries(result.roundOps[i] || {}).map(([t, op]) => (
                      <span key={t} className="step-op">
                        <span className="muted">{t}:</span> {opLabel(op)}
                      </span>
                    ))}
                  </div>
                  <ul className="step-actions">
                    {s.actions.map((a, j) => (
                      <li key={j}>{a}</li>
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
