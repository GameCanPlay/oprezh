import { useEffect, useState } from 'react';
import { PAGERS, actionCodes, frameLetter } from '../engine/paging.js';
import { solvePaging, pagingOptions, answerFor, compareAnswer, defaultQuestions, formatValue } from '../engine/answers.js';
import samplesData from '../data/samples.json';
import { ModeToggle, SamplePicker, SampleInfo, CheckSummary, FieldVerdict, MoodleEntries } from './PracticeShared.jsx';

const SAMPLES = samplesData.paging;

function parseRefs(str) {
  return str
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter((x) => x !== '')
    .map(Number)
    .filter((n) => !Number.isNaN(n));
}

function randomRefString() {
  const len = 12 + Math.floor(Math.random() * 6);
  const maxPage = 5 + Math.floor(Math.random() * 3);
  const refs = [];
  for (let i = 0; i < len; i++) refs.push(Math.floor(Math.random() * maxPage));
  return refs.join(' ');
}

// A „Kész megoldás” módban és a „Oldd meg magad” cellánkénti ellenőrzésénél a szöveges
// (egybeírt) Moodle-kérdést is hivatkozásonként kérjük be.
const cellQuestion = (q) => (q.format === 'text' ? { ...q, format: undefined } : q);

function lockText(opts) {
  const parts = [];
  if (opts.lockSteps > 0) parts.push(`tárba fagyasztás: ${opts.lockSteps} lépés`);
  if (opts.loadSetsRefBit === false) parts.push('betöltéskor a használt bit 0');
  return parts.length ? ` (${parts.join(', ')})` : '';
}

function PagingTable({ result, frames, title }) {
  const codes = actionCodes(result.steps);
  const anyLock = result.steps.some((s) => s.frozen.some(Boolean));
  return (
    <div className="result">
      <h3>{title}</h3>
      <div className="paging-summary">
        <span className="badge fault-badge">Laphibák: {result.faults}</span>
        <span className="badge hit-badge">Találatok: {result.hits}</span>
        {result.unserved > 0 && <span className="badge blocked-badge">Kiszolgálatlan (*): {result.unserved}</span>}
        <span className="badge">
          Laphiba-arány: {((result.faults / result.steps.length) * 100).toFixed(0)}%
        </span>
      </div>

      <div className="paging-scroll">
        <table className="paging-table">
          <thead>
            <tr>
              <th>Hiv.</th>
              {result.steps.map((s, i) => (
                <th key={i} className={s.blocked ? 'blocked-col' : s.fault ? 'fault-col' : 'hit-col'}>{s.ref}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: frames }).map((_, row) => (
              <tr key={row}>
                <td className="frame-label">{frameLetter(row)}</td>
                {result.steps.map((s, i) => {
                  const val = s.frames[row];
                  const justLoaded = s.frameIndex === row;
                  const frozen = s.frozen[row];
                  return (
                    <td key={i} className={`${justLoaded ? 'cell-new' : ''} ${frozen ? 'cell-frozen' : ''}`} title={frozen ? 'fagyasztott' : undefined}>
                      {val === null || val === undefined ? '' : val}
                      {frozen && <span className="frozen-mark" aria-label="fagyasztott">❄</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="fault-row">
              <td className="frame-label">Hiba?</td>
              {result.steps.map((s, i) => (
                <td key={i}>{s.blocked ? '*' : s.fault ? '✗' : '✓'}</td>
              ))}
            </tr>
            <tr className="code-row">
              <td className="frame-label">Betöltés</td>
              {codes.map((c, i) => (
                <td key={i}>{c}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small">
        ✗ = laphiba (az adott lap nem volt a memóriában), ✓ = találat, * = a kérés nem szolgálható ki
        (minden keret fagyasztott). A kiemelt cella az éppen behozott lap
        {anyLock ? ', ❄ = a lépés után fagyasztott keret (az első találatig, legfeljebb a megadott lépésszámig)' : ''}.
      </p>
    </div>
  );
}

// Hivatkozásonkénti legördülő (a ZH „Betöltés:” sora). A `prefilled` első elemeket a feladat megadta.
export function ActionsInput({ q, sample, expected, value, onChange, fields }) {
  const refs = sample.refs;
  const from = q.prefilled ?? 0;
  const opts = pagingOptions(sample, q);
  const letters = Array.from({ length: sample.frames }, (_, i) => frameLetter(i));
  const choices = (ref) => [
    '-',
    ...letters.map((l) => (q.withPage ? `${l}${ref}` : l)),
    ...(opts.lockSteps > 0 ? ['*'] : []),
  ];
  const v = value || [];
  const fieldAt = (i) => fields?.find((f) => f.key === i);
  const wrong = fields ? fields.filter((f) => !f.ok && !f.skipped).length : 0;
  return (
    <div>
      <div className="paging-scroll">
        <table className="paging-table paging-answer">
          <thead>
            <tr>
              <th>Hiv.</th>
              {refs.map((r, i) => (
                <th key={i}>{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="frame-label">Betöltés</td>
              {refs.map((r, i) => {
                if (i < from) return <td key={i} className="cell-given">{expected[i]}</td>;
                const f = fieldAt(i);
                const cls = f && !f.skipped ? (f.ok ? 'is-ok' : 'is-bad') : '';
                return (
                  <td key={i} className={cls}>
                    <select
                      aria-label={`${i + 1}. hivatkozás (${r})`}
                      value={v[i] ?? ''}
                      onChange={(e) => {
                        const next = [...v];
                        next[i] = e.target.value;
                        onChange(next);
                      }}
                    >
                      <option value="">?</option>
                      {choices(r).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    {f && !f.skipped && (
                      <div className={f.ok ? 'field-ok' : 'field-bad'}>{f.ok ? '✓' : `✗ ${f.expected}`}</div>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {fields && (
        <div className="field-line small">
          {fields.every((f) => f.skipped) ? (
            <span className="field-skip">nincs megadva</span>
          ) : wrong === 0 ? (
            <span className="field-ok">✓ minden hivatkozás helyes</span>
          ) : (
            <span className="field-bad">✗ {wrong} hibás hivatkozás (a helyes kód a cella alatt)</span>
          )}
        </div>
      )}
      {from > 0 && <p className="muted small">Az első {from} betöltést a feladat megadta.</p>}
    </div>
  );
}

export default function PagingPractice({ params }) {
  const [refStr, setRefStr] = useState('7 0 1 2 0 3 0 4 2 3 0 3 2');
  const [frames, setFrames] = useState(3);
  const [algo, setAlgo] = useState('fifo');
  const [lockSteps, setLockSteps] = useState(0);
  // ZH-konvenció alapból: betöltéskor a használt bit 0.
  const [zeroBit, setZeroBit] = useState(true);
  const [solved, setSolved] = useState(false);
  const [mode, setMode] = useState('solution');
  const [sampleId, setSampleId] = useState('');
  const [modified, setModified] = useState(false);
  const [answers, setAnswers] = useState({});
  const [checks, setChecks] = useState(null);
  const [showSolution, setShowSolution] = useState(false);

  const refs = parseRefs(refStr);
  const pager = PAGERS[algo];
  const sample = SAMPLES.find((s) => s.id === sampleId) || null;
  const useSampleQuestions = sample && !modified;

  const options = {};
  if (pager.supportsLock && lockSteps > 0) options.lockSteps = lockSteps;
  if (pager.hasRefBit && zeroBit) options.loadSetsRefBit = false;
  const current = useSampleQuestions ? sample : { algorithm: algo, frames, refs, options };
  const questions = useSampleQuestions ? sample.questions : defaultQuestions('paging');

  // Futtatások a táblákhoz: a minta minden „actions” kérdéséhez a saját beállításával, különben egy.
  const runs = useSampleQuestions
    ? questions.filter((q) => q.type === 'actions').map((q) => ({ q, result: solvePaging(current, q) }))
    : refs.length
      ? [{ q: null, result: solvePaging(current) }]
      : [];

  const resetOutputs = () => {
    setSolved(false);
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
    setRefStr(s.refs.join(' '));
    setFrames(s.frames);
    setAlgo(s.algorithm);
    setLockSteps(s.options?.lockSteps ?? 0);
    setZeroBit(s.options?.loadSetsRefBit === false);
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
      setRefStr(p.refs.join(' '));
      setFrames(p.frames);
      setAlgo(p.algorithm);
      setLockSteps(p.options?.lockSteps ?? 0);
      setZeroBit(p.options?.loadSetsRefBit === false);
    }
    if (params.mode) setMode(params.mode);
  }, []);

  const randomize = () => {
    setRefStr(randomRefString());
    setSampleId('');
    setModified(false);
    setAnswers({});
    resetOutputs();
  };

  const check = () => {
    if (!current.refs.length) return;
    const out = {};
    for (const q of questions) {
      const cq = cellQuestion(q);
      out[q.id] = compareAnswer(cq, answerFor('paging', current, cq), answers[q.id]);
    }
    setChecks(out);
  };

  const allFields = checks ? Object.values(checks).flat() : [];
  const showResult = mode === 'solution' ? solved : showSolution;

  return (
    <div className="panel">
      <h1>Lapcsere</h1>
      <p className="muted">
        Add meg a hivatkozási sorozatot és a keretek számát, válassz algoritmust. A táblázat
        oszloponként egy hivatkozás; a pirossal jelölt oszlop laphiba. „Oldd meg magad” módban te adod
        meg, melyik keretbe kerül a lap, az app ellenőrzi.
      </p>

      <div className="controls-row">
        <ModeToggle mode={mode} onChange={(m) => { setMode(m); setChecks(null); setShowSolution(false); }} />
        <SamplePicker samples={SAMPLES} value={sampleId} onChange={loadSample} />
      </div>

      <SampleInfo sample={sample} modified={modified} />

      <div className="toolbar">
        <button className="ghost" onClick={randomize}>🎲 Véletlen sorozat</button>
      </div>

      <div className="controls-row wrap">
        <label className="grow">
          Hivatkozási sorozat:{' '}
          <input
            type="text"
            value={refStr}
            onChange={(e) => { setRefStr(e.target.value); changed(); }}
            style={{ width: '100%', maxWidth: 480 }}
          />
        </label>
      </div>
      <div className="controls-row">
        <label>
          Keretek száma:{' '}
          <input type="number" min="1" max="8" value={frames} onChange={(e) => { setFrames(Number(e.target.value)); changed(); }} style={{ width: 60 }} />
        </label>
        <label>
          Algoritmus:{' '}
          <select value={algo} onChange={(e) => { setAlgo(e.target.value); changed(); }}>
            {Object.entries(PAGERS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
        {pager.supportsLock && (
          <label>
            Tárba fagyasztás (lépés, 0 = nincs):{' '}
            <input type="number" min="0" max="20" value={lockSteps} onChange={(e) => { setLockSteps(Math.max(0, Number(e.target.value) || 0)); changed(); }} style={{ width: 60 }} />
          </label>
        )}
        {pager.hasRefBit && (
          <label className="check-label">
            <input type="checkbox" checked={zeroBit} onChange={(e) => { setZeroBit(e.target.checked); changed(); }} />{' '}
            Betöltéskor a használt bit 0 (ZH-konvenció)
          </label>
        )}
        {mode === 'solution' && <button className="primary" onClick={() => setSolved(refs.length > 0)}>Megoldás</button>}
      </div>
      {useSampleQuestions && runs.length > 1 && (
        <p className="muted small">
          A minta kérdései saját beállítással futnak (pl. a második rész tárba fagyasztással); a fenti mezők a minta alapbeállítását mutatják.
        </p>
      )}

      {mode === 'practice' && (
        <div className="practice">
          {questions.map((q) => {
            const cq = cellQuestion(q);
            return (
              <div key={q.id} className="question-block">
                <div className="question-prompt">{q.prompt}</div>
                {q.type === 'actions' ? (
                  current.refs.length > 0 && (
                    <ActionsInput
                      q={cq}
                      sample={current}
                      expected={answerFor('paging', current, cq)}
                      value={answers[q.id]}
                      onChange={(v) => { setAnswers((a) => ({ ...a, [q.id]: v })); setChecks(null); }}
                      fields={checks?.[q.id]}
                    />
                  )
                ) : (
                  <div className="field-grid">
                    {(() => {
                      const f = checks?.[q.id]?.[0];
                      return (
                        <label className={`field-cell ${f && !f.skipped ? (f.ok ? 'is-ok' : 'is-bad') : ''}`}>
                          Laphibák:{' '}
                          <input
                            type="number"
                            min="0"
                            value={answers[q.id] ?? ''}
                            onChange={(e) => { setAnswers((a) => ({ ...a, [q.id]: e.target.value })); setChecks(null); }}
                            style={{ width: 70 }}
                          />
                          <FieldVerdict field={f} />
                        </label>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })}
          <div className="controls-row">
            <button className="primary" onClick={check}>Ellenőrzés</button>
            {checks && !showSolution && (
              <button className="ghost" onClick={() => setShowSolution(true)}>Megoldás megmutatása</button>
            )}
          </div>
          {checks && <CheckSummary fields={allFields} />}
        </div>
      )}

      {showResult && runs.length > 0 && (
        <>
          {(useSampleQuestions || mode === 'practice') && (
            <div className="result">
              <h3>{useSampleQuestions ? 'A ZH-kérdések helyes válasza' : 'A kérdések helyes válasza'}</h3>
              <div className="review">
                {questions.map((q) => {
                  const exp = answerFor('paging', current, q);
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
          {runs.map(({ q, result }, i) => (
            <PagingTable
              key={i}
              result={result}
              frames={current.frames}
              title={`${result.algorithm}${lockText(pagingOptions(current, q))}`}
            />
          ))}
        </>
      )}
    </div>
  );
}
