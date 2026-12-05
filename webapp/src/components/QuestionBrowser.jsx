import { useMemo, useState } from 'react';
import allQuestions from '../data/questions.json';

// Ékezet- és kisbetű-független kereséshez.
function fold(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const TOPICS = (() => {
  const map = new Map();
  for (const q of allQuestions) map.set(q.topic, q.topicLabel);
  return [...map.entries()].map(([key, label]) => ({ key, label }));
})();
const TOPIC_ORDER = new Map(TOPICS.map((t, i) => [t.key, i]));

const INDEXED = allQuestions.map((q) => ({
  ...q,
  haystack: fold(`${q.statement} ${q.explanation || ''}`),
}));

function hasExplanation(q) {
  return q.explanation && q.explanation.trim() !== '-';
}

export default function QuestionBrowser() {
  const [query, setQuery] = useState('');
  const [topics, setTopics] = useState(new Set());
  const [answerFilter, setAnswerFilter] = useState('all'); // all | true | false
  const [onlyZh, setOnlyZh] = useState(false);
  const [sort, setSort] = useState('topic'); // topic | zh
  const [hideAnswers, setHideAnswers] = useState(false);
  const [showExplanations, setShowExplanations] = useState(false);
  const [revealed, setRevealed] = useState(new Set());
  const [openExpl, setOpenExpl] = useState(new Set());

  const list = useMemo(() => {
    const q = fold(query.trim());
    const out = INDEXED.filter(
      (x) =>
        (topics.size === 0 || topics.has(x.topic)) &&
        (answerFilter === 'all' || String(x.answer) === answerFilter) &&
        (!onlyZh || x.zhCount > 0) &&
        (!q || x.haystack.includes(q))
    );
    out.sort((a, b) =>
      sort === 'zh'
        ? b.zhCount - a.zhCount || TOPIC_ORDER.get(a.topic) - TOPIC_ORDER.get(b.topic)
        : TOPIC_ORDER.get(a.topic) - TOPIC_ORDER.get(b.topic) || b.zhCount - a.zhCount
    );
    return out;
  }, [query, topics, answerFilter, onlyZh, sort]);

  const toggleIn = (setter) => (key) =>
    setter((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const toggleTopic = toggleIn(setTopics);
  const toggleReveal = toggleIn(setRevealed);
  const toggleExpl = toggleIn(setOpenExpl);

  const setHide = (v) => {
    setHideAnswers(v);
    setRevealed(new Set());
  };

  const trueCount = list.filter((x) => x.answer).length;

  return (
    <div className="panel qb">
      <h1>Kérdésbank</h1>
      <p className="muted">
        Az összes igaz-hamis kérdés egy listában, a helyes válasszal. Ha elrejted a válaszokat,
        egy kattintás a válaszra felfedi.
      </p>

      <div className="qb-controls">
        <input
          className="qb-search"
          type="search"
          placeholder="Keresés az állításokban és indoklásokban"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="qb-row">
          <div className="qb-seg" role="group" aria-label="Válasz szerinti szűrés">
            {[
              ['all', 'Mind'],
              ['true', 'Igaz'],
              ['false', 'Hamis'],
            ].map(([k, label]) => (
              <button key={k} className={answerFilter === k ? 'on' : ''} onClick={() => setAnswerFilter(k)}>
                {label}
              </button>
            ))}
          </div>
          <label className="check-label">
            <input type="checkbox" checked={onlyZh} onChange={(e) => setOnlyZh(e.target.checked)} /> Csak ZH-ban
            szerepelt
          </label>
          <label>
            Rendezés:{' '}
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="topic">témakör szerint</option>
              <option value="zh">ZH-előfordulás szerint</option>
            </select>
          </label>
        </div>
        <div className="qb-row">
          <label className="check-label">
            <input type="checkbox" checked={hideAnswers} onChange={(e) => setHide(e.target.checked)} /> Válaszok
            elrejtése
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={showExplanations}
              onChange={(e) => {
                setShowExplanations(e.target.checked);
                setOpenExpl(new Set());
              }}
            />{' '}
            Minden indoklás kibontva
          </label>
        </div>
        <div className="chips">
          {TOPICS.map((t) => (
            <button key={t.key} className={`chip ${topics.has(t.key) ? 'on' : ''}`} onClick={() => toggleTopic(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="qb-summary muted">
        {list.length} / {allQuestions.length} kérdés · {trueCount} igaz, {list.length - trueCount} hamis
      </div>

      {list.length === 0 ? (
        <p className="muted">Nincs a szűrésnek megfelelő kérdés.</p>
      ) : (
        <div className="qb-table">
          {list.map((q, i) => {
            const groupStart = sort === 'topic' && (i === 0 || list[i - 1].topic !== q.topic);
            const shown = !hideAnswers || revealed.has(q.id);
            const explOpen = showExplanations || openExpl.has(q.id);
            return (
              <div key={q.id} className="qb-item-wrap">
                {groupStart && <div className="qb-group">{q.topicLabel}</div>}
                <div className="qb-item">
                  <div className="qb-main">
                    <div className="qb-statement">{q.statement}</div>
                    <div className="qb-meta">
                      {sort === 'zh' && <span className="review-topic">{q.topicLabel}</span>}
                      {q.zhCount > 0 && (
                        <span className="qb-badge zh" title={q.exams.join(', ')}>
                          {q.zhCount}× ZH
                        </span>
                      )}
                      {q.uncertain && (
                        <span className="qb-badge warn" title="A válasz egyik forrásból sem olvasható ki biztosan; az előadásanyag alapján adtuk meg.">
                          bizonytalan
                        </span>
                      )}
                      {hasExplanation(q) && !showExplanations && (
                        <button className="qb-link" onClick={() => toggleExpl(q.id)}>
                          {explOpen ? 'indoklás elrejtése' : 'indoklás'}
                        </button>
                      )}
                    </div>
                    {explOpen && hasExplanation(q) && shown && <div className="review-expl">{q.explanation}</div>}
                  </div>
                  <button
                    className={`qb-answer ${shown ? (q.answer ? 'yes' : 'no') : 'hidden'} ${hideAnswers ? 'clickable' : ''}`}
                    onClick={() => hideAnswers && toggleReveal(q.id)}
                    aria-label={shown ? (q.answer ? 'Igaz' : 'Hamis') : 'Válasz felfedése'}
                    title={hideAnswers ? (shown ? 'Kattints az elrejtéshez' : 'Kattints a felfedéshez') : undefined}
                  >
                    {shown ? (q.answer ? 'I' : 'H') : '?'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
