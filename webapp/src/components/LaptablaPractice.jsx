import { useMemo, useState } from 'react';
import { generateTask, analyzeFigure, explain } from '../engine/laptabla.js';
import { answerFor, compareAnswer, formatValue, LAPTABLA_LABELS } from '../engine/answers.js';
import samplesData from '../data/samples.json';
import PageTableFigure from './PageTableFigure.jsx';
import { ModeToggle, SamplePicker, SampleInfo, CheckSummary, FieldVerdict, MoodleEntries } from './PracticeShared.jsx';

const SAMPLES = samplesData.laptabla;
const BOOL_TYPES = new Set(['pageFault', 'frameWriteBack']);
// Az objektum alakú válaszok mezői, a bevitel sorrendjében.
const FIELDS = { diskLocation: ['device', 'block'], physAddr: ['frame', 'offset'] };

const newSeed = () => 1 + Math.floor(Math.random() * 999999);

function formatAnswer(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    return Object.entries(v).map(([k, x]) => `${LAPTABLA_LABELS[k] ?? k}: ${formatValue(x)}`).join(', ');
  }
  return formatValue(v);
}

// A kérdésekben szereplő lapok és keretek (a memóriában lévő lapnál a kerete is) kiemelése.
function highlightFor(figure, questions, analysis) {
  const pages = new Set();
  const frames = new Set();
  const addPage = (n) => {
    pages.add(n);
    const p = analysis.pages.get(n);
    if (p?.kind === 'memory') frames.add(p.frame);
  };
  for (const q of questions) {
    if (q.page !== undefined) addPage(q.page);
    if (q.frame !== undefined) frames.add(q.frame);
    if (q.type === 'physAddr' && figure.vaddr) addPage(figure.vaddr.page);
  }
  return { pages: [...pages], frames: [...frames] };
}

const cellClass = (f) => `field-cell ${f && !f.skipped ? (f.ok ? 'is-ok' : 'is-bad') : ''}`;

export function AnswerInput({ q, devices, value, onChange, fields }) {
  const fieldAt = (key) => fields?.find((f) => f.key === key);
  if (FIELDS[q.type]) {
    const v = value || {};
    const set = (k, x) => onChange({ ...v, [k]: x });
    return (
      <div className="field-grid">
        {FIELDS[q.type].map((k) => (
          <label key={k} className={cellClass(fieldAt(k))}>
            {LAPTABLA_LABELS[k]}:{' '}
            {k === 'device' ? (
              <select data-field={k} value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)}>
                <option value="">?</option>
                {devices.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            ) : (
              <input type="number" min="0" data-field={k} value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)} style={{ width: 80 }} />
            )}
            <FieldVerdict field={fieldAt(k)} />
          </label>
        ))}
      </div>
    );
  }
  const f = fieldAt('all');
  let input;
  if (q.choices || BOOL_TYPES.has(q.type)) {
    const choices = q.choices || ['Igen', 'Nem'];
    input = (
      <select className="lt-select" data-field="all" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">?</option>
        {choices.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
    );
  } else {
    input = <input type="number" min="0" data-field="all" value={value ?? ''} onChange={(e) => onChange(e.target.value)} style={{ width: 70 }} />;
  }
  return (
    <div className="field-grid">
      <label className={`${cellClass(f)} lt-cell`}>
        {input}
        <FieldVerdict field={f} />
      </label>
    </div>
  );
}

export default function LaptablaPractice() {
  const [mode, setMode] = useState('solution');
  const [sampleId, setSampleId] = useState('');
  const [seed, setSeed] = useState(newSeed);
  const [answers, setAnswers] = useState({});
  const [checks, setChecks] = useState(null);
  const [solved, setSolved] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  const sample = SAMPLES.find((s) => s.id === sampleId) || null;
  const generated = useMemo(() => generateTask(seed), [seed]);
  const task = sample || generated;
  const analysis = useMemo(() => analyzeFigure(task.figure), [task]);
  const questions = task.questions;
  const answer = (q) => answerFor('laptabla', task, q, analysis);

  const resetOutputs = () => {
    setAnswers({});
    setChecks(null);
    setSolved(false);
    setShowSolution(false);
  };

  const loadSample = (id) => {
    setSampleId(id);
    resetOutputs();
  };

  const newTask = () => {
    setSeed(newSeed());
    setSampleId('');
    resetOutputs();
  };

  const check = () => {
    const out = {};
    for (const q of questions) out[q.id] = compareAnswer(q, answer(q), answers[q.id]);
    setChecks(out);
  };

  const allFields = checks ? Object.values(checks).flat() : [];
  const showResult = mode === 'solution' ? solved : showSolution;
  const highlight = showResult ? highlightFor(task.figure, questions, analysis) : undefined;

  return (
    <div className="panel" data-seed={sample ? undefined : seed}>
      <h1>Laptábla</h1>
      <p className="muted">
        A ZH 2. részének laptáblás feladata: a taszk laptáblája a diszk blokk leíróval és a kerettábla
        alapján kell megmondani, hol van egy lap, mit tesz a memóriakezelő hivatkozáskor, és kié egy keret.
        A „🎲 Új feladat” véletlen, ZH-szerű feladatot generál; a korábbi ZH-feladatok a listából választhatók.
      </p>

      <div className="controls-row">
        <ModeToggle mode={mode} onChange={(m) => { setMode(m); setChecks(null); setShowSolution(false); }} />
        <SamplePicker samples={SAMPLES} value={sampleId} onChange={loadSample} customLabel="Generált feladat" />
      </div>

      <SampleInfo sample={sample} modified={false} />

      <div className="toolbar">
        <button className="ghost" onClick={newTask}>🎲 Új feladat</button>
        {mode === 'solution' && <button className="primary" onClick={() => setSolved(true)}>Megoldás</button>}
      </div>

      <PageTableFigure figure={task.figure} highlight={highlight} />

      <details className="lt-rules">
        <summary>Hogyan olvasd az ábrát? (ZH-konvenciók)</summary>
        <ul>
          <li>A <strong>valid</strong> bit dönt: I esetén a lap a keret oszlopban álló keretben van; N esetén a keret oszlop értéke elavult (csak zavaró).</li>
          <li>N + <strong>swap</strong>: a lap a háttértáron van; hivatkozáskor „Betölt egy adott lapot egy szabad keretbe.”</li>
          <li>N + <strong>ZF</strong> (zero-fill): a lap még sehol sincs; hivatkozáskor „Lefoglal egy szabad keretet, és kinullázza.”</li>
          <li>N + más eszköz (pl. <strong>sda1</strong>, fill-from-text): a lap a programfájlból töltődik be, a háttértáron van.</li>
          <li>Kerettábla: foglalt keret, amire a taszk egyik valid lapja sem mutat → egy másik taszk lapja; az <strong>acc</strong> azt adja, hány taszk használja; <strong>dirty</strong> = 1 esetén felszabadítás előtt ki kell írni.</li>
          <li>Fizikai cím: kezdőcím = a lap kerete, az eltolás a virtuális címé.</li>
        </ul>
      </details>

      {mode === 'practice' && (
        <div className="practice">
          {questions.map((q) => (
            <div key={q.id} className="question-block" data-qid={q.id}>
              <div className="question-prompt">{q.prompt}</div>
              <AnswerInput
                q={q}
                devices={analysis.devices}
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

      {showResult && (
        <div className="result">
          <h3>{sample ? 'A ZH-kérdések helyes válasza' : 'A kérdések helyes válasza'}</h3>
          <div className="review">
            {questions.map((q) => {
              const exp = answer(q);
              return (
                <div key={q.id} className="review-item" data-qid={q.id}>
                  <div className="review-statement">{q.prompt}</div>
                  <div className="review-answer">
                    <strong>{formatAnswer(exp)}</strong>
                  </div>
                  <div className="lt-explain small muted">{explain(task.figure, q)}</div>
                  {sample && <MoodleEntries question={q} expected={exp} labels={LAPTABLA_LABELS} />}
                </div>
              );
            })}
          </div>
          <p className="muted small">Az ábrán a kérdésekben szereplő lapok és keretek sora ki van emelve.</p>
        </div>
      )}
    </div>
  );
}
