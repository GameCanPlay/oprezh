// A kérdésszöveg {1}…{n} helyeinek feldolgozása (válaszadás és kiértékelés közös része).

import PageTableFigure from '../PageTableFigure.jsx';

const SLOT_RE = /\{(\d+)\}/g;

export function hasInlineSlots(text) {
  return /\{\d+\}/.test(text);
}

// A szöveget darabokra bontja; a helyek a renderSlot(index 0-tól) eredményével jelennek meg.
export function renderTemplate(text, renderSlot) {
  const out = [];
  let last = 0;
  let m;
  SLOT_RE.lastIndex = 0;
  while ((m = SLOT_RE.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const i = Number(m[1]) - 1;
    out.push(<span key={`s${m.index}`}>{renderSlot(i)}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// Kódösszeállításnál az első sor a feladat szövege, a többi a kód (<pre>-ben).
export function splitCode(text) {
  const nl = text.indexOf('\n');
  if (nl < 0) return { lead: text, code: '' };
  return { lead: text.slice(0, nl), code: text.slice(nl + 1) };
}

// A kérdés szövege a helyekkel; kódnál a kódrész <pre>-ben. Prompt-soros kérdésnél (nincs {n})
// a szöveg után a sorok jönnek, a renderRows() adja őket.
export function QuestionText({ q, renderSlot, renderRows }) {
  const inline = hasInlineSlots(q.text);
  const figure = q.figureData ? (
    <PageTableFigure figure={q.figureData} />
  ) : q.figure && (
    <div className="fs-figure">
      <span className="fs-figure-label">Ábra (szövegesen):</span> {q.figure}
    </div>
  );
  if (q.type === 'kodosszeallitas') {
    const { lead, code } = splitCode(q.text);
    return (
      <>
        <div className="fs-text">{renderTemplate(lead, renderSlot)}</div>
        {code && <pre className="fs-code">{renderTemplate(code, renderSlot)}</pre>}
      </>
    );
  }
  return (
    <>
      <div className="fs-text">{inline ? renderTemplate(q.text, renderSlot) : q.text}</div>
      {figure}
      {!inline && renderRows && <div className="fs-rows">{renderRows()}</div>}
    </>
  );
}
