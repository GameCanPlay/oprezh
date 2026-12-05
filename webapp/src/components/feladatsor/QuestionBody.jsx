import DragBlanks from './DragBlanks.jsx';
import OrderList from './OrderList.jsx';
import { QuestionText } from './template.jsx';

// Egy kérdés válaszadó felülete típus szerint. A response formája az engine/feladatsor.js szerinti;
// sorrendnél a displayOrder a megjelenített sorrend (a response null, amíg nem rendezte).
export default function QuestionBody({ q, response, onChange, displayOrder }) {
  if (q.type === 'behuzos' || q.type === 'kodosszeallitas') {
    return <DragBlanks q={q} response={response} onChange={onChange} />;
  }

  if (q.type === 'sorrend') {
    return (
      <>
        <div className="fs-text">{q.text}</div>
        <OrderList order={response || displayOrder} onChange={onChange} />
        {!response && (
          <div className="fs-order-hint muted small">
            Amíg nem mozgatsz elemet, a kérdés megválaszolatlan.{' '}
            <button type="button" className="tf clear fs-order-accept" onClick={() => onChange([...displayOrder])}>
              Ez a sorrendem
            </button>
          </div>
        )}
      </>
    );
  }

  if (q.type === 'feleletvalasztos') {
    return (
      <>
        <div className="fs-text">{q.text}</div>
        <div className="fs-options">
          {q.options.map((opt) => (
            <label key={opt} className={`fs-option ${response === opt ? 'on' : ''}`}>
              <input
                type="radio"
                name={`fs-${q.id}`}
                checked={response === opt}
                onChange={() => onChange(opt)}
              />
              <span>{opt}</span>
            </label>
          ))}
        </div>
        {response != null && (
          <button type="button" className="tf clear" onClick={() => onChange(null)}>
            törlés
          </button>
        )}
      </>
    );
  }

  // kitöltős és legördülős
  const values = response || q.blanks.map(() => null);
  const set = (i, v) => {
    const next = [...values];
    next[i] = v === '' ? null : v;
    onChange(next);
  };

  const renderSlot = (i) => {
    const b = q.blanks[i];
    if (q.type === 'legordulo') {
      return (
        <select
          className="fs-select"
          data-slot={i}
          value={values[i] ?? ''}
          onChange={(e) => set(i, e.target.value)}
        >
          <option value="">— válassz —</option>
          {b.choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        type="text"
        className="fs-input"
        data-slot={i}
        value={values[i] ?? ''}
        onChange={(e) => set(i, e.target.value)}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={`${i + 1}. hely`}
      />
    );
  };

  const renderRows = () =>
    q.blanks.map((b, i) => (
      <label key={i} className="fs-row">
        <span className="fs-row-prompt">{b.prompt}</span>
        {renderSlot(i)}
      </label>
    ));

  return <QuestionText q={q} renderSlot={renderSlot} renderRows={renderRows} />;
}
