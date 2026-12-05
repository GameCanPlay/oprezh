import { useState, useMemo } from 'react';
import bank from '../data/feladatsor.json';
import QuestionBody from './feladatsor/QuestionBody.jsx';
import PageTableFigure from './PageTableFigure.jsx';
import { hasInlineSlots, renderTemplate, splitCode } from './feladatsor/template.jsx';
import { gradeQuestion, isAnswered, formatPoints } from '../engine/feladatsor.js';

const DEFAULT_COUNT = 10;
const FEHER_EXAM = '__feher__'; // a csak FEHER-gyűjteményből jövő tételek szűrőkulcsa

export const TYPE_LABELS = {
  kitoltos: 'Kitöltős',
  legordulo: 'Legördülős',
  behuzos: 'Behúzós',
  feleletvalasztos: 'Feleletválasztós',
  sorrend: 'Sorrend',
  kodosszeallitas: 'Kódösszeállítás',
};

export const STATUS = {
  helyes: { cls: 'ok', label: 'Helyes' },
  reszben: { cls: 'fs-reszben', label: 'Részben helyes' },
  hibas: { cls: 'bad', label: 'Helytelen' },
  'nincs-valasz': { cls: 'skip', label: 'Nincs megválaszolva' },
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Kevert kezdősorrend, amely (n>1 esetén) nem azonos a helyessel.
export function shuffledOrder(items) {
  if (items.length < 2) return [...items];
  let o;
  do o = shuffle(items);
  while (o.every((x, i) => x === items[i]));
  return o;
}

function uniqueBy(list, keyFn, labelFn) {
  const map = new Map();
  for (const x of list) map.set(keyFn(x), labelFn(x));
  return [...map.entries()].map(([key, label]) => ({ key, label }));
}

const examYear = (e) => Number(e.slice(0, 4));

function toggleIn(setter, key) {
  setter((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  });
}

function ChipGroup({ title, items, selected, onToggle }) {
  return (
    <div className="setup-topics">
      <div className="muted" style={{ marginBottom: 6 }}>
        {title} (üres = mind):
      </div>
      <div className="chips">
        {items.map((t) => (
          <button
            key={t.key}
            className={`chip ${selected.has(t.key) ? 'on' : ''}`}
            onClick={() => onToggle(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function sourceLabel(s) {
  return s.kind === 'gyujtemeny' ? `${s.label}, ${s.q}. blokk` : `${s.label}, ${s.q}. kérdés`;
}

function Uncertainty({ blank }) {
  if (!blank || !blank.uncertain) return null;
  return (
    <div className="fs-uncertain">
      ⚠ {blank.uncertainReason}
      {blank.note && <div className="fs-note">{blank.note}</div>}
    </div>
  );
}

// A kiértékelés helyenkénti része.
export function ReviewParts({ q, grade }) {
  if (q.type === 'feleletvalasztos') {
    const given = grade.parts[0].given;
    return (
      <ul className="fs-parts">
        {q.options.map((opt) => {
          const isCorrect = opt === q.answer;
          const chosen = opt === given;
          return (
            <li key={opt} className={isCorrect ? 'ok' : chosen ? 'bad' : ''}>
              {isCorrect ? '✓' : chosen ? '✗' : '·'} {opt}
              {chosen && <span className="muted"> (a te válaszod)</span>}
              {isCorrect && !chosen && <span className="muted"> (helyes válasz)</span>}
            </li>
          );
        })}
      </ul>
    );
  }

  if (q.type === 'sorrend') {
    return (
      <>
        {grade.parts[0].given === null ? (
          <div className="review-answer muted">Nem rendezted az elemeket.</div>
        ) : (
          <ol className="fs-parts">
            {grade.parts.map((p, i) => (
              <li key={i} className={p.ok ? 'ok' : 'bad'}>
                {p.ok ? '✓' : '✗'} {p.given}
              </li>
            ))}
          </ol>
        )}
        <div className="review-answer">
          Helyes sorrend: <strong>{q.answer.join(' → ')}</strong>
        </div>
      </>
    );
  }

  return (
    <ul className="fs-parts">
      {grade.parts.map((p, i) => {
        const b = q.blanks[i];
        const given = p.given === null || p.given === undefined || p.given === '' ? null : p.given;
        return (
          <li key={i} className={p.ok ? 'ok' : 'bad'} data-slot={i}>
            <span className="fs-part-num">{i + 1}.</span>
            {b.prompt && <span className="fs-part-prompt">{b.prompt}:</span>}{' '}
            {p.ok ? '✓' : '✗'} {given === null ? <em className="muted">üres</em> : <strong>{given}</strong>}
            {!p.ok && (
              <>
                {' '}
                · helyes: <strong>{p.correct}</strong>
              </>
            )}
            {b.uncertain && <span className="fs-warn-mark" title="Bizonytalan válasz"> ⚠</span>}
            {q.type === 'kitoltos' && b.accept && b.accept.length > 1 && (
              <div className="fs-accept muted small">Elfogadott alakok: {b.accept.join(' / ')}</div>
            )}
            <Uncertainty blank={b} />
          </li>
        );
      })}
    </ul>
  );
}

export function verdictText(q, grade) {
  const st = STATUS[grade.status].label;
  const pts = `${formatPoints(grade.earned)}/${formatPoints(grade.max)} pont`;
  if (q.type === 'feleletvalasztos' || grade.status === 'nincs-valasz') return `${st} · ${pts}`;
  const good = grade.parts.filter((p) => p.ok).length;
  const unit = q.type === 'sorrend' ? 'elem jó helyen' : 'hely jó';
  return `${st} · ${good}/${grade.parts.length} ${unit} · ${pts}`;
}

// A kérdés szövege a kiértékelésben: a helyek sorszámmal jelölve.
export function ReviewText({ q }) {
  const mark = (i) => <span className="fs-mark">{i + 1}.</span>;
  if (q.type === 'kodosszeallitas') {
    const { lead, code } = splitCode(q.text);
    return (
      <>
        <div className="review-statement">{renderTemplate(lead, mark)}</div>
        {code && <pre className="fs-code">{renderTemplate(code, mark)}</pre>}
      </>
    );
  }
  return (
    <>
      <div className="review-statement fs-text">
        {hasInlineSlots(q.text) ? renderTemplate(q.text, mark) : q.text}
      </div>
      {q.figureData ? (
        <PageTableFigure figure={q.figureData} />
      ) : q.figure && (
        <div className="fs-figure">
          <span className="fs-figure-label">Ábra (szövegesen):</span> {q.figure}
        </div>
      )}
    </>
  );
}

export default function FeladatsorPractice() {
  const types = useMemo(
    () =>
      Object.keys(TYPE_LABELS)
        .filter((t) => bank.some((q) => q.type === t))
        .map((t) => ({ key: t, label: TYPE_LABELS[t] })),
    []
  );
  const topics = useMemo(() => uniqueBy(bank, (q) => q.topic, (q) => q.topicLabel), []);
  const exams = useMemo(() => {
    const all = [...new Set(bank.flatMap((q) => q.exams))].sort(
      (a, b) => examYear(a) - examYear(b) || a.localeCompare(b, 'hu')
    );
    const items = all.map((e) => ({ key: e, label: e }));
    if (bank.some((q) => q.exams.length === 0)) items.push({ key: FEHER_EXAM, label: 'FEHER-gyűjtemény' });
    return items;
  }, []);

  const [selTypes, setSelTypes] = useState(new Set());
  const [selTopics, setSelTopics] = useState(new Set());
  const [selExams, setSelExams] = useState(new Set());
  const [withUncertain, setWithUncertain] = useState(true);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [quiz, setQuiz] = useState(null); // {questions, responses, orders, submitted}

  const pool = useMemo(
    () =>
      bank.filter(
        (q) =>
          (selTypes.size === 0 || selTypes.has(q.type)) &&
          (selTopics.size === 0 || selTopics.has(q.topic)) &&
          (selExams.size === 0 ||
            q.exams.some((e) => selExams.has(e)) ||
            (selExams.has(FEHER_EXAM) && q.exams.length === 0)) &&
          (withUncertain || !q.uncertain)
      ),
    [selTypes, selTopics, selExams, withUncertain]
  );

  const start = () => {
    const picked = shuffle(pool).slice(0, Math.min(count, pool.length));
    const orders = {};
    for (const q of picked) if (q.type === 'sorrend') orders[q.id] = shuffledOrder(q.answer);
    setQuiz({ questions: picked, responses: {}, orders, submitted: false });
  };

  const setResponse = (id, val) => {
    setQuiz((s) => ({ ...s, responses: { ...s.responses, [id]: val } }));
  };

  const submit = () => {
    setQuiz((s) => ({ ...s, submitted: true }));
    window.scrollTo(0, 0);
  };

  if (!quiz) {
    return (
      <div className="panel">
        <h1>Feladatsor-gyakorló</h1>
        <p className="muted">
          A ZH 2. részének nem számolós kérdései korábbi ZH-kból és a FEHER-féle kidolgozásból:
          kitöltős, legördülős, behúzós, feleletválasztós, sorrend és kódösszeállítás. Nincs negatív
          pont; a több helyből álló kérdések arányos részpontot adnak. Nincs időkorlát.
        </p>

        <div className="setup">
          <div className="setup-row">
            <label htmlFor="fs-count">Kérdések száma</label>
            <input
              id="fs-count"
              type="number"
              min="1"
              max={Math.max(1, pool.length)}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value)))}
            />
            <span className="muted fs-available">(elérhető: {pool.length})</span>
          </div>

          <div className="setup-row">
            <label>
              <input
                type="checkbox"
                className="fs-uncertain-toggle"
                checked={withUncertain}
                onChange={(e) => setWithUncertain(e.target.checked)}
              />{' '}
              bizonytalan válaszú kérdések is
            </label>
          </div>

          <ChipGroup
            title="Kérdéstípus"
            items={types}
            selected={selTypes}
            onToggle={(k) => toggleIn(setSelTypes, k)}
          />
          <ChipGroup
            title="Témakörök"
            items={topics}
            selected={selTopics}
            onToggle={(k) => toggleIn(setSelTopics, k)}
          />
          <ChipGroup
            title="Vizsga"
            items={exams}
            selected={selExams}
            onToggle={(k) => toggleIn(setSelExams, k)}
          />

          <button className="primary big" onClick={start} disabled={pool.length === 0}>
            Gyakorlás indítása
          </button>
        </div>
      </div>
    );
  }

  const { questions, responses, orders, submitted } = quiz;

  if (submitted) {
    const grades = questions.map((q) => gradeQuestion(q, responses[q.id] ?? null));
    const earned = grades.reduce((s, g) => s + g.earned, 0);
    const max = grades.reduce((s, g) => s + g.max, 0);
    const pct = max ? (earned / max) * 100 : 0;
    const counts = { helyes: 0, reszben: 0, hibas: 0, 'nincs-valasz': 0 };
    grades.forEach((g) => counts[g.status]++);

    return (
      <div className="panel">
        <h1>Eredmény</h1>
        <div className="result-banner fs-banner">
          <div className="result-score">
            {formatPoints(earned)} / {formatPoints(max)} pont ({pct.toFixed(0)}%)
          </div>
          <div>
            Helyes: {counts.helyes} · Részben helyes: {counts.reszben} · Helytelen: {counts.hibas} ·
            Nincs megválaszolva: {counts['nincs-valasz']}
          </div>
        </div>

        <div className="review">
          {questions.map((q, i) => {
            const g = grades[i];
            return (
              <div
                key={q.id}
                className={`review-item ${STATUS[g.status].cls}`}
                data-qid={q.id}
                data-type={q.type}
                data-status={g.status}
              >
                <div className="review-head fs-head">
                  <span className="review-num">{i + 1}.</span>
                  <span className="review-topic">{q.topicLabel}</span>
                  <span className="fs-type">{TYPE_LABELS[q.type]}</span>
                  {q.uncertain && <span className="fs-uncertain-tag">bizonytalan válasz</span>}
                  <span className="review-verdict">{verdictText(q, g)}</span>
                </div>
                <ReviewText q={q} />
                <ReviewParts q={q} grade={g} />
                {q.explanation && <div className="review-expl">Indoklás: {q.explanation}</div>}
                <div className="fs-sources muted small">Forrás: {q.sources.map(sourceLabel).join(' · ')}</div>
              </div>
            );
          })}
        </div>

        <button className="primary big" onClick={() => setQuiz(null)}>
          Új gyakorlás
        </button>
      </div>
    );
  }

  const answered = questions.filter((q) => isAnswered(q, responses[q.id] ?? null)).length;

  return (
    <div className="panel">
      <div className="quiz-bar">
        <div>
          Megválaszolva: {answered} / {questions.length}
        </div>
        <button className="primary" onClick={submit}>
          Beadás
        </button>
      </div>

      <div className="quiz-list">
        {questions.map((q, i) => (
          <div key={q.id} className="quiz-q fs-q" data-qid={q.id} data-type={q.type}>
            <div className="quiz-q-head fs-head">
              <span className="review-num">{i + 1}.</span>
              <span className="review-topic">{q.topicLabel}</span>
              <span className="fs-type">{TYPE_LABELS[q.type]}</span>
              <span className="fs-points muted">{formatPoints(q.points)} pont</span>
            </div>
            <QuestionBody
              q={q}
              response={responses[q.id] ?? null}
              displayOrder={orders[q.id]}
              onChange={(v) => setResponse(q.id, v)}
            />
          </div>
        ))}
      </div>

      <button className="primary big" onClick={submit}>
        Beadás és kiértékelés
      </button>
    </div>
  );
}
