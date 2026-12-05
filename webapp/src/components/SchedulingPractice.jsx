import { useEffect, useState } from 'react';
import { SCHEDULERS, DEFAULT_MULTILEVEL, DEFAULT_MFQ, levelLabel } from '../engine/scheduling.js';
import { solveSample, answerFor, compareAnswer, defaultQuestions, formatValue, KINDS } from '../engine/answers.js';
import samplesData from '../data/samples.json';
import {
  ModeToggle,
  SamplePicker,
  SampleInfo,
  TokenSequenceInput,
  CheckSummary,
  FieldVerdict,
  MoodleEntries,
} from './PracticeShared.jsx';

const SAMPLES = samplesData.scheduling;
const COLORS = ['#4f86c6', '#e09f3e', '#9a6fb0', '#5aa469', '#d1495b', '#48a9a6', '#c05746'];
const POLICIES = [
  { value: 'fcfs', label: 'FCFS' },
  { value: 'rr', label: 'Round Robin' },
  { value: 'sjf', label: 'SJF' },
  { value: 'srtf', label: 'SRTF' },
];

export function colorFor(id, ids) {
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

const labelOf = (t) => t.label ?? t.id;

// A ZH-jelölésű címke ([prioritás,érkezés,löket] vagy [érkezés,löket]) frissítése szerkesztés után.
function relabel(t) {
  if (!t.label || !/^\[.*\]$/.test(t.label)) return t;
  const parts = t.label.split(',').length;
  const label = parts >= 3 ? `[${t.priority ?? 0},${t.arrival},${t.burst}]` : `[${t.arrival},${t.burst}]`;
  return { ...t, label };
}

function configFromSample(sample) {
  const cfg = sample.config || {};
  return {
    quantum: cfg.quantum ?? 2,
    cpus: cfg.cpus ?? 1,
    ml: sample.algorithm === 'multilevel' ? cfg : DEFAULT_MULTILEVEL,
    mfq: sample.algorithm === 'mfq' ? cfg : DEFAULT_MFQ,
  };
}

export function GanttRow({ timeline, totalTime, ids, labels }) {
  return (
    <>
      <div className="gantt">
        {timeline.map((s, i) => {
          const width = ((s.end - s.start) / totalTime) * 100;
          const name = s.id === 'idle' ? '—' : labels[s.id] ?? s.id;
          return (
            <div
              key={i}
              className="gantt-slice"
              style={{ width: `${width}%`, background: colorFor(s.id, ids) }}
              title={`${name}: ${s.start}–${s.end}`}
            >
              <span className="gantt-label">{name}</span>
            </div>
          );
        })}
      </div>
      <div className="gantt-axis">
        {timeline.map((s, i) => (
          <span key={i} style={{ width: `${((s.end - s.start) / totalTime) * 100}%` }}>
            {s.start}
          </span>
        ))}
        <span className="gantt-end">{totalTime}</span>
      </div>
    </>
  );
}

function SolutionView({ result, tasks }) {
  const ids = tasks.map((t) => t.id);
  const labels = Object.fromEntries(tasks.map((t) => [t.id, labelOf(t)]));
  const timelines = result.timelines || [result.timeline];
  const totalTime = Math.max(...timelines.flat().map((s) => s.end), 1);
  return (
    <div className="result">
      <h3>{result.algorithm} — Gantt-diagram</h3>
      {timelines.map((tl, c) => (
        <div key={c} className="gantt-cpu">
          {timelines.length > 1 && <div className="gantt-cpu-label">{c + 1}. CPU</div>}
          <GanttRow timeline={tl} totalTime={totalTime} ids={ids} labels={labels} />
        </div>
      ))}

      <h3>Időjellemzők</h3>
      <div className="table-scroll">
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
                <td>{labels[t.id]}</td>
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
    </div>
  );
}

function questionLabels(q, tasks) {
  if (q.tasks) return q.tasks;
  return [...new Set(tasks.map(labelOf))];
}

export function QuestionInput({ q, tasks, levelOptions, value, onChange, fields }) {
  const kind = KINDS[q.type];
  const fieldFor = (key) => fields?.find((f) => f.key === key);

  if (q.type === 'order') {
    const tokens = [...new Set([...tasks.map(labelOf), ...(q.extraTokens || [])])];
    const isText = q.format === 'text';
    const marks = fields && !isText ? (value || []).map((_, i) => !fieldFor(i)?.ok) : undefined;
    const wrong = fields && !isText ? fields.filter((f) => !f.ok && !f.skipped) : [];
    const firstBad = wrong.length ? wrong[0].key : null;
    return (
      <div>
        <TokenSequenceInput tokens={tokens} value={value} onChange={onChange} marks={marks} />
        {fields && isText && (
          <div className="field-line">
            <FieldVerdict field={fields[0]} />
          </div>
        )}
        {fields && !isText && (
          <div className="field-line small">
            {fields.every((f) => f.skipped) ? (
              <span className="field-skip">nincs megadva</span>
            ) : wrong.length === 0 ? (
              <span className="field-ok">✓ a sorrend helyes</span>
            ) : (
              <span className="field-bad">
                ✗ az első eltérés a {firstBad + 1}. helyen · helyes sorrend:{' '}
                <span className="field-expected">{formatValue(fields.map((f) => f.expected).filter((x) => x !== undefined))}</span>
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (kind === 'map') {
    const labels = questionLabels(q, tasks);
    const v = value || {};
    return (
      <div className="field-grid">
        {labels.map((l) => {
          const f = fieldFor(l);
          return (
            <label key={l} className={`field-cell ${f && !f.skipped ? (f.ok ? 'is-ok' : 'is-bad') : ''}`}>
              <span className="field-name">{l}:</span>
              {q.type === 'level' ? (
                <select value={v[l] ?? ''} onChange={(e) => onChange({ ...v, [l]: e.target.value })}>
                  <option value="">?</option>
                  {levelOptions.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                  <option value="—">— (nincs a rendszerben)</option>
                </select>
              ) : (
                <input type="number" value={v[l] ?? ''} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />
              )}
              <FieldVerdict field={f} />
            </label>
          );
        })}
      </div>
    );
  }

  // skalár (pl. átlag)
  const f = fields?.[0];
  return (
    <div className="field-grid">
      <label className={`field-cell ${f && !f.skipped ? (f.ok ? 'is-ok' : 'is-bad') : ''}`}>
        <input type="number" step="0.01" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
        <FieldVerdict field={f} />
      </label>
    </div>
  );
}

export default function SchedulingPractice({ params }) {
  const [tasks, setTasks] = useState(randomTasks);
  const [algo, setAlgo] = useState('fcfs');
  const [quantum, setQuantum] = useState(2);
  const [cpus, setCpus] = useState(1);
  const [ml, setMl] = useState(DEFAULT_MULTILEVEL);
  const [mfqCfg, setMfqCfg] = useState(DEFAULT_MFQ);
  const [result, setResult] = useState(null);
  const [mode, setMode] = useState('solution');
  const [sampleId, setSampleId] = useState('');
  const [modified, setModified] = useState(false);
  const [answers, setAnswers] = useState({});
  const [checks, setChecks] = useState(null);
  const [showSolution, setShowSolution] = useState(false);

  const scheduler = SCHEDULERS[algo];
  const sample = SAMPLES.find((s) => s.id === sampleId) || null;
  const useSampleQuestions = sample && !modified;

  const config =
    algo === 'rr' ? { quantum } : algo === 'srtf' ? { cpus } : algo === 'multilevel' ? ml : algo === 'mfq' ? mfqCfg : {};
  const current = { tasks, algorithm: algo, config };
  const questions = useSampleQuestions
    ? sample.questions
    : defaultQuestions('scheduling', { cpus: algo === 'srtf' ? cpus : 1 });
  const levelOptions =
    algo === 'mfq'
      ? [...(mfqCfg.quantums || [2, 4]).map((q) => `RR[${q}]`), 'FCFS']
      : algo === 'multilevel'
        ? ml.levels.map(levelLabel)
        : [];

  const resetOutputs = () => {
    setResult(null);
    setChecks(null);
    setShowSolution(false);
  };

  const changed = () => {
    resetOutputs();
    if (sampleId) setModified(true);
  };

  const loadSample = (id) => {
    setSampleId(id);
    setModified(false);
    setAnswers({});
    resetOutputs();
    const s = SAMPLES.find((x) => x.id === id);
    if (!s) return;
    const c = configFromSample(s);
    setTasks(s.tasks.map((t) => ({ priority: 0, ...t })));
    setAlgo(s.algorithm);
    setQuantum(c.quantum);
    setCpus(c.cpus);
    setMl(c.ml);
    setMfqCfg(c.mfq);
  };

  // Az oktatófelületről (vagy más nézetből) kapott előtöltés, csak mountkor.
  useEffect(() => {
    if (!params) return;
    if (params.sampleId) {
      loadSample(params.sampleId);
    } else if (params.preset) {
      const p = params.preset;
      const c = configFromSample(p);
      setSampleId('');
      setModified(false);
      setAnswers({});
      resetOutputs();
      setTasks(p.tasks.map((t) => ({ priority: 0, ...t })));
      setAlgo(p.algorithm);
      setQuantum(c.quantum);
      setCpus(c.cpus);
      setMl(c.ml);
      setMfqCfg(c.mfq);
    }
    if (params.mode) setMode(params.mode);
  }, []);

  const update = (idx, field, val) => {
    setTasks((ts) => ts.map((t, i) => (i === idx ? relabel({ ...t, [field]: Number(val) }) : t)));
    changed();
  };

  const addTask = () => {
    setTasks((ts) => {
      const used = new Set(ts.map((t) => t.id));
      let k = ts.length + 1;
      while (used.has(`T${k}`)) k += 1;
      return [...ts, { id: `T${k}`, arrival: 0, burst: 3, priority: 1 }];
    });
    changed();
  };

  const removeTask = (idx) => {
    setTasks((ts) => {
      // A címkézett (mintából betöltött) taszkok neve marad; a többiek a legkisebb szabad
      // T-számot kapják, így két taszknak sosem lesz azonos az azonosítója.
      const remaining = ts.filter((_, i) => i !== idx);
      const used = new Set(remaining.filter((t) => t.label).map((t) => t.id));
      let k = 1;
      return remaining.map((t) => {
        if (t.label) return t;
        while (used.has(`T${k}`)) k += 1;
        const id = `T${k}`;
        used.add(id);
        k += 1;
        return { ...t, id };
      });
    });
    changed();
  };

  const setLevel = (i, patch) => {
    setMl((c) => ({ ...c, levels: c.levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
    changed();
  };

  const solve = () => setResult(solveSample('scheduling', current));

  const check = () => {
    const r = solveSample('scheduling', current);
    const out = {};
    for (const q of questions) out[q.id] = compareAnswer(q, answerFor('scheduling', current, q, r), answers[q.id]);
    setResult(r);
    setChecks(out);
  };

  const allFields = checks ? Object.values(checks).flat() : [];
  const solutionResult = mode === 'solution' ? result : showSolution ? result : null;

  return (
    <div className="panel">
      <h1>Ütemezés</h1>
      <p className="muted">
        Add meg a taszkokat (érkezési idő, CPU-löket, prioritás), válassz algoritmust, és nézd meg a
        Gantt-diagramot és az időjellemzőket. Alacsonyabb prioritásszám = fontosabb (a többszintű
        ütemezőnél a fontosabb prioritást a beállítás adja meg). „Oldd meg magad” módban te adod meg a
        megoldást, az app ellenőrzi.
      </p>

      <div className="controls-row">
        <ModeToggle mode={mode} onChange={(m) => { setMode(m); setChecks(null); setShowSolution(false); }} />
        <SamplePicker samples={SAMPLES} value={sampleId} onChange={loadSample} />
      </div>

      <SampleInfo sample={sample} modified={modified} />

      <div className="toolbar">
        <button className="ghost" onClick={() => { setTasks(randomTasks()); setSampleId(''); setModified(false); setAnswers({}); resetOutputs(); }}>
          🎲 Véletlen feladat
        </button>
        <button className="ghost" onClick={addTask}>
          + Taszk
        </button>
      </div>

      <div className="table-scroll">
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
                <td>{labelOf(t)}</td>
                <td>
                  <input type="number" min="0" value={t.arrival} onChange={(e) => update(i, 'arrival', e.target.value)} />
                </td>
                <td>
                  <input type="number" min="1" value={t.burst} onChange={(e) => update(i, 'burst', e.target.value)} />
                </td>
                {scheduler.needsPriority && (
                  <td>
                    <input type="number" min="0" value={t.priority ?? 0} onChange={(e) => update(i, 'priority', e.target.value)} />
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
      </div>

      <div className="controls-row">
        <label>
          Algoritmus:{' '}
          <select value={algo} onChange={(e) => { setAlgo(e.target.value); changed(); }}>
            {Object.entries(SCHEDULERS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
        {scheduler.needsQuantum && (
          <label>
            Időszelet (q):{' '}
            <input type="number" min="1" value={quantum} onChange={(e) => { setQuantum(Number(e.target.value)); changed(); }} style={{ width: 60 }} />
          </label>
        )}
        {scheduler.needsCpus && (
          <label>
            CPU-k száma:{' '}
            <input type="number" min="1" max="4" value={cpus} onChange={(e) => { setCpus(Math.max(1, Math.min(4, Number(e.target.value) || 1))); changed(); }} style={{ width: 60 }} />
          </label>
        )}
        {scheduler.needsQuantums && (
          <>
            {[0, 1].map((i) => (
              <label key={i}>
                {i + 1}. szint időszelete:{' '}
                <input
                  type="number"
                  min="1"
                  value={mfqCfg.quantums[i]}
                  onChange={(e) => {
                    const qs = [...mfqCfg.quantums];
                    qs[i] = Number(e.target.value);
                    setMfqCfg({ quantums: qs });
                    changed();
                  }}
                  style={{ width: 60 }}
                />
              </label>
            ))}
            <span className="muted small">3. szint: FCFS</span>
          </>
        )}
        {mode === 'solution' && <button className="primary" onClick={solve}>Megoldás</button>}
      </div>

      {scheduler.needsLevels && (
        <div className="controls-row level-config">
          <label>
            Fontosabb (felső szintű) prioritás:{' '}
            <input type="number" min="0" value={ml.highPriority} onChange={(e) => { setMl({ ...ml, highPriority: Number(e.target.value) }); changed(); }} style={{ width: 60 }} />
          </label>
          {ml.levels.map((l, i) => (
            <label key={i}>
              {i === 0 ? 'Felső szint' : 'Alsó szint'}:{' '}
              <select value={l.policy} onChange={(e) => setLevel(i, { policy: e.target.value })}>
                {POLICIES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
              {l.policy === 'rr' && (
                <>
                  {' '}q ={' '}
                  <input type="number" min="1" value={l.quantum ?? 2} onChange={(e) => setLevel(i, { quantum: Number(e.target.value) })} style={{ width: 56 }} />
                </>
              )}
            </label>
          ))}
        </div>
      )}

      {mode === 'practice' && (
        <div className="practice">
          {questions.map((q) => (
            <div key={q.id} className="question-block">
              <div className="question-prompt">{q.prompt}</div>
              <QuestionInput
                q={q}
                tasks={tasks}
                levelOptions={levelOptions}
                value={answers[q.id]}
                onChange={(v) => { setAnswers((a) => ({ ...a, [q.id]: v })); setChecks(null); }}
                fields={checks?.[q.id]}
              />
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

      {solutionResult && (
        <>
          {questions.length > 0 && (useSampleQuestions || mode === 'practice') && (
            <div className="result">
              <h3>{useSampleQuestions ? 'A ZH-kérdések helyes válasza' : 'A kérdések helyes válasza'}</h3>
              <div className="review">
                {questions.map((q) => {
                  const exp = answerFor('scheduling', current, q, solutionResult);
                  return (
                    <div key={q.id} className="review-item">
                      <div className="review-statement">{q.prompt}</div>
                      <div className="review-answer">
                        <strong>{q.format === 'text' && Array.isArray(exp) ? exp.join('') : formatValue(exp)}</strong>
                      </div>
                      {useSampleQuestions && <MoodleEntries question={q} expected={exp} />}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <SolutionView result={solutionResult} tasks={tasks} />
        </>
      )}
    </div>
  );
}
