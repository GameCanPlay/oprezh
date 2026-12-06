import { useMemo, useState } from 'react';
import { TOPICS, topicById } from './topics.js';
import Stepper from './Stepper.jsx';

// Oktatófelület: témakör + altéma választó, magyarázat, majd a kidolgozott példa léptetése.
// A példa adata szerkeszthető (a gyakorló formátumában), újragenerálható és véletlenre cserélhető.
// A `params.topic` / `params.sub` kezdőértéket ad (más nézetből érkező mélylinkhez).
export default function OktatoView({ goTo, params }) {
  const first = topicById(params?.topic);
  const firstSub = first.subtopics.find((s) => s.id === params?.sub) ?? first.subtopics[0];
  const [topicId, setTopicId] = useState(first.id);
  const [subId, setSubId] = useState(firstSub.id);
  const [data, setData] = useState(firstSub.example);
  const [text, setText] = useState(() => firstSub.toText(firstSub.example));
  const [origin, setOrigin] = useState('example');
  const [error, setError] = useState(null);
  const [index, setIndex] = useState(0);
  const [runKey, setRunKey] = useState(0);

  const topic = topicById(topicId);
  const sub = topic.subtopics.find((s) => s.id === subId) ?? topic.subtopics[0];

  const load = (nextSub, nextData, nextOrigin) => {
    setSubId(nextSub.id);
    setData(nextData);
    setText(nextSub.toText(nextData));
    setOrigin(nextOrigin);
    setError(null);
    setIndex(0);
    setRunKey((k) => k + 1);
  };

  const selectTopic = (t) => {
    setTopicId(t.id);
    load(t.subtopics[0], t.subtopics[0].example, 'example');
  };

  const regenerate = () => {
    const parsed = sub.parseText(text, data);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError(null);
    setData(parsed.data);
    setOrigin('custom');
    setIndex(0);
    setRunKey((k) => k + 1);
  };

  const setParam = (key, value) => {
    setData((d) => ({ ...d, [key]: value }));
    setOrigin('custom');
    setError(null);
    setIndex(0);
    setRunKey((k) => k + 1);
  };

  const run = useMemo(() => {
    if (error) return null;
    try {
      return sub.run(data);
    } catch (e) {
      return { failed: e.message };
    }
  }, [sub, data, error]);

  const steps = run && !run.failed ? run.steps : [];
  const idx = Math.min(index, Math.max(0, steps.length - 1));
  const step = steps[idx];
  const isLast = steps.length > 0 && idx === steps.length - 1;

  const openPractice = () => {
    if (origin === 'example' && sub.sampleId) goTo(topic.practiceView, { mode: 'practice', sampleId: sub.sampleId });
    else goTo(topic.practiceView, { mode: 'practice', preset: sub.practice(data) });
  };

  return (
    <div className="panel okt">
      <h1>Oktató: hogyan számoljuk?</h1>
      <p className="muted">
        Válassz témakört és altémát: a magyarázat után egy kidolgozott példát léptethetsz végig
        döntésenként. A példa adatait átírhatod, vagy kérhetsz véletlen példát, és a végén átléphetsz
        a gyakorlóba.
      </p>

      <div className="chips okt-topics" role="group" aria-label="Témakör">
        {TOPICS.map((t) => (
          <button key={t.id} className={`chip ${t.id === topic.id ? 'on' : ''}`} onClick={() => selectTopic(t)}>
            {t.title}
          </button>
        ))}
      </div>

      {topic.intro}

      <div className="chips okt-subs" role="group" aria-label="Altéma">
        {topic.subtopics.map((s) => (
          <button
            key={s.id}
            className={`chip ${s.id === sub.id ? 'on' : ''}`}
            onClick={() => load(s, s.example, 'example')}
          >
            {s.title}
          </button>
        ))}
      </div>

      <div className="okt-sub-intro">
        <h2>{sub.title}</h2>
        <sub.Intro />
      </div>

      <div className="okt-data">
        <h3>A kidolgozott példa</h3>
        <p className="small muted">
          Példa: {sub.exampleSource}
          {origin === 'custom' && ' · módosított adat'}
          {origin === 'random' && ' · véletlen adat'}
        </p>
        {sub.exampleText && origin === 'example' && <p className="small okt-example-text">{sub.exampleText}</p>}
        <label className="okt-data-label">
          {sub.dataLabel ?? 'Adatok (soronként egy taszk):'}
          <textarea
            className="okt-textarea"
            value={text}
            rows={Math.max(3, text.split('\n').length + 1)}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {sub.params.length > 0 && (
          <div className="controls-row okt-params">
            {sub.params.map((p) => (
              <label key={p.key}>
                {p.label}:{' '}
                <input
                  type="number"
                  min={p.min ?? 1}
                  max={p.max ?? 99}
                  value={data[p.key] ?? p.min ?? 1}
                  style={{ width: 60 }}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isInteger(v) && v >= (p.min ?? 1) && v <= (p.max ?? 99)) setParam(p.key, v);
                  }}
                />
              </label>
            ))}
          </div>
        )}
        <div className="toolbar">
          <button className="primary" onClick={regenerate}>
            Újragenerálás
          </button>
          <button className="ghost" onClick={() => load(sub, sub.random(), 'random')}>
            Véletlen példa
          </button>
        </div>
        {data.note && <p className="small okt-note">{data.note}</p>}
        {error && <p className="okt-error">{error}</p>}
      </div>

      {run?.failed && <p className="okt-error">A példa nem oldható meg: {run.failed}</p>}

      {!error && step && (
        <>
          <Stepper count={steps.length} index={idx} onChange={setIndex} resetKey={runKey} />
          <div className="okt-step">
            <h3>{step.title}</h3>
            <sub.StepView step={step} />
          </div>
          {isLast && (
            <div className="okt-final">
              <h3>Összefoglaló</h3>
              <sub.FinalView final={run.final} />
              <button className="primary okt-practice-link" onClick={openPractice}>
                Oldd meg magad a gyakorlóban →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
