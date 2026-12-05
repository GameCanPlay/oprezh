// Közös UI-elemek a számolós gyakorlókhoz: módváltó, mintaválasztó, mintaleírás,
// zsetonsoros bevitel és az ellenőrzés visszajelzései.
import { formatValue, checkMoodle } from '../engine/answers.js';

export function sourceLabel(source) {
  if (!source) return '';
  return `${source.year} ${source.exam}, ${source.question}. kérdés`;
}

export function ModeToggle({ mode, onChange }) {
  return (
    <div className="chips mode-toggle" role="group" aria-label="Mód">
      <button className={`chip ${mode === 'solution' ? 'on' : ''}`} onClick={() => onChange('solution')}>
        Kész megoldás
      </button>
      <button className={`chip ${mode === 'practice' ? 'on' : ''}`} onClick={() => onChange('practice')}>
        Oldd meg magad
      </button>
    </div>
  );
}

// value: a minta id-ja, vagy '' a saját (vagy generált) feladathoz; customLabel: ennek a felirata.
export function SamplePicker({ samples, value, onChange, customLabel = 'Saját feladat' }) {
  return (
    <label className="sample-picker">
      Korábbi ZH-feladat:{' '}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{customLabel}</option>
        {samples.map((s) => (
          <option key={s.id} value={s.id}>
            {sourceLabel(s.source)} – {s.title}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SampleInfo({ sample, modified }) {
  if (!sample) return null;
  const sources = [sample.source, ...(sample.otherSources || [])];
  return (
    <div className="sample-info">
      <div className="sample-head">
        <strong>{sample.title}</strong>
        <span className="badge">{sources.map(sourceLabel).join(' · ')}</span>
      </div>
      <p className="sample-text">{sample.text}</p>
      {modified ? (
        <p className="small sample-warn">
          Módosított feladat: a ZH-kérdések és a Moodle-adatok el vannak rejtve, az alap kérdéssor érvényes.
        </p>
      ) : (
        <>
          {sample.moodleStatus && <p className="small"><span className="muted">Moodle: </span>{sample.moodleStatus}</p>}
          {sample.note && <p className="small muted">Megjegyzés: {sample.note}</p>}
          {sample.knownDiscrepancy && <p className="small sample-warn">Ismert eltérés: {sample.knownDiscrepancy}</p>}
        </>
      )}
      <p className="small muted">Forrás: {sources.map((s) => s.file).join(', ')}</p>
    </div>
  );
}

// Zsetonsoros bevitel: a zsetonokra kattintva a sor végére kerülnek.
// marks: indexenként true (hibás) a pirosan jelölendő elemekhez.
export function TokenSequenceInput({ tokens, value, onChange, marks, disabled }) {
  const seq = value || [];
  return (
    <div className="token-input">
      <div className="token-row token-answer" aria-label="Megadott sorrend">
        {seq.length === 0 && <span className="muted small">(üres — kattints a lenti zsetonokra)</span>}
        {seq.map((t, i) => (
          <span key={i} className={`token ${marks?.[i] ? 'bad' : ''} ${marks && !marks[i] ? 'good' : ''}`}>
            {t}
          </span>
        ))}
      </div>
      <div className="token-row">
        {tokens.map((t) => (
          <button key={t} className="token token-btn" disabled={disabled} onClick={() => onChange([...seq, t])}>
            {t}
          </button>
        ))}
        <button className="ghost token-tool" disabled={disabled || !seq.length} onClick={() => onChange(seq.slice(0, -1))} title="Az utolsó törlése" aria-label="Az utolsó törlése">
          ⌫
        </button>
        <button className="ghost token-tool" disabled={disabled || !seq.length} onClick={() => onChange([])}>
          Törlés
        </button>
      </div>
    </div>
  );
}

// fields: compareAnswer kimenetek egy listában.
export function CheckSummary({ fields }) {
  const total = fields.length;
  const good = fields.filter((f) => f.ok).length;
  const skipped = fields.filter((f) => f.skipped).length;
  const pass = good === total && total > 0;
  return (
    <div className={`result-banner ${pass ? 'pass' : 'fail'}`}>
      <div className="result-score">
        {good} / {total} mező helyes
      </div>
      <div>
        {pass ? 'Minden mező helyes.' : `${total - good - skipped} hibás${skipped ? `, ${skipped} nincs megadva` : ''}.`}
      </div>
    </div>
  );
}

export function FieldVerdict({ field }) {
  if (!field) return null;
  if (field.skipped) return <span className="field-skip">nincs megadva</span>;
  if (field.ok) return <span className="field-ok">✓</span>;
  return (
    <span className="field-bad">
      ✗ <span className="field-expected">helyes: {formatValue(field.expected)}</span>
    </span>
  );
}

// A Moodle-ben beadott válaszok a megoldó értékével összevetve (a „Kész megoldás” módhoz).
// labels: a mezőnevek (entry.field) megjelenített címkéje, pl. { round: 'kör' }.
export function MoodleEntries({ question, expected, labels }) {
  const rows = checkMoodle(question, expected);
  if (!rows.length) return null;
  return (
    <div className="moodle-entries small">
      <span className="muted">Moodle-ben beadott: </span>
      {rows.map((r, i) => {
        const field = r.entry.field !== undefined ? labels?.[r.entry.field] ?? r.entry.field : undefined;
        const where = r.entry.index !== undefined ? `${r.entry.index + 1}.` : r.entry.task ?? field ?? '';
        return (
          <span key={i} className={`moodle-entry ${r.ok ? '' : 'mismatch'}`} title={r.ok ? 'a megoldóval összhangban' : 'eltér a megoldótól'}>
            {where && <span className="muted">{where} </span>}
            {formatValue(r.entry.given)} {r.entry.correct ? '✓' : '✗'}
            {r.entry.from && <span className="muted"> ({r.entry.from})</span>}
          </span>
        );
      })}
    </div>
  );
}
