import { useState, useMemo, useEffect, useRef } from 'react';
import allQuestions from '../data/questions.json';
import { pickDistinct, distinctCount } from '../engine/truefalse.js';

const QUIZ_SIZE = 15;
const QUIZ_SECONDS = 10 * 60;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function topicList() {
  const map = new Map();
  for (const q of allQuestions) map.set(q.topic, q.topicLabel);
  return [...map.entries()].map(([key, label]) => ({ key, label }));
}

function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export default function TrueFalseQuiz() {
  const topics = useMemo(topicList, []);
  const [selectedTopics, setSelectedTopics] = useState(new Set());
  const [count, setCount] = useState(QUIZ_SIZE);
  const [timed, setTimed] = useState(true);
  const [quiz, setQuiz] = useState(null); // {questions, answers, submitted, remaining}

  const timerRef = useRef(null);
  const [remaining, setRemaining] = useState(QUIZ_SECONDS);

  const pool = useMemo(() => {
    if (selectedTopics.size === 0) return allQuestions;
    return allQuestions.filter((q) => selectedTopics.has(q.topic));
  }, [selectedTopics]);
  // Ugyanannak a kérdésnek a változataiból (variantGroup) egy tesztben csak egy szerepelhet.
  const available = useMemo(() => distinctCount(pool), [pool]);

  useEffect(() => {
    if (!quiz || quiz.submitted || !timed) return;
    timerRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(timerRef.current);
          setQuiz((q) => (q && !q.submitted ? { ...q, submitted: true } : q));
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [quiz?.started, quiz?.submitted, timed]);

  const start = () => {
    const picked = pickDistinct(shuffle(pool), count);
    setQuiz({ questions: picked, answers: {}, submitted: false, started: Date.now() });
    setRemaining(QUIZ_SECONDS);
  };

  const setAnswer = (id, val) => {
    setQuiz((q) => ({ ...q, answers: { ...q.answers, [id]: val } }));
  };

  const submit = () => {
    clearInterval(timerRef.current);
    setQuiz((q) => ({ ...q, submitted: true }));
  };

  const toggleTopic = (key) => {
    setSelectedTopics((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  };

  if (!quiz) {
    return (
      <div className="panel">
        <h1>Igaz-hamis teszt</h1>
        <p className="muted">
          A ZH 1. részének szimulációja. Pontozás: helyes +1, hibás −0.5, üres 0. Megfeleléshez 60%.
        </p>

        <div className="setup">
          <div className="setup-row">
            <label>Kérdések száma</label>
            <input
              type="number"
              min="1"
              max={available}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value)))}
            />
            <span className="muted">(elérhető: {available})</span>
          </div>

          <div className="setup-row">
            <label>
              <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} /> 10
              perces időkorlát
            </label>
          </div>

          <div className="setup-topics">
            <div className="muted" style={{ marginBottom: 6 }}>
              Témakörök (üres = mind):
            </div>
            <div className="chips">
              {topics.map((t) => (
                <button
                  key={t.key}
                  className={`chip ${selectedTopics.has(t.key) ? 'on' : ''}`}
                  onClick={() => toggleTopic(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <button className="primary big" onClick={start} disabled={pool.length === 0}>
            Teszt indítása
          </button>
        </div>
      </div>
    );
  }

  const { questions, answers, submitted } = quiz;

  if (submitted) {
    let raw = 0;
    questions.forEach((q) => {
      const a = answers[q.id];
      if (a === undefined) return;
      raw += a === q.answer ? 1 : -0.5;
    });
    const score = Math.max(0, raw);
    const maxScore = questions.length;
    const pct = (score / maxScore) * 100;
    const passed = pct >= 60;

    return (
      <div className="panel">
        <h1>Eredmény</h1>
        <div className={`result-banner ${passed ? 'pass' : 'fail'}`}>
          <div className="result-score">
            {score.toFixed(1)} / {maxScore} pont ({pct.toFixed(0)}%)
          </div>
          <div>{passed ? 'Megfelelt (≥60%)' : 'Nem érte el a 60%-ot'}</div>
        </div>
        <p className="muted">Nyers pont (negatívval): {raw.toFixed(1)}. Az eredmény nem mehet 0 alá.</p>

        <div className="review">
          {questions.map((q, i) => {
            const a = answers[q.id];
            const correct = a === q.answer;
            const state = a === undefined ? 'skip' : correct ? 'ok' : 'bad';
            return (
              <div key={q.id} className={`review-item ${state}`}>
                <div className="review-head">
                  <span className="review-num">{i + 1}.</span>
                  <span className="review-topic">{q.topicLabel}</span>
                  <span className="review-verdict">
                    {a === undefined
                      ? 'nincs válasz (0)'
                      : correct
                      ? 'helyes (+1)'
                      : 'hibás (−0.5)'}
                  </span>
                </div>
                <div className="review-statement">{q.statement}</div>
                <div className="review-answer">
                  Helyes válasz: <strong>{q.answer ? 'IGAZ' : 'HAMIS'}</strong>
                  {a !== undefined && (
                    <> · a te válaszod: {a ? 'IGAZ' : 'HAMIS'}</>
                  )}
                </div>
                {q.explanation && q.explanation !== '-' && (
                  <div className="review-expl">Indoklás: {q.explanation}</div>
                )}
              </div>
            );
          })}
        </div>

        <button className="primary big" onClick={() => setQuiz(null)}>
          Új teszt
        </button>
      </div>
    );
  }

  const answered = Object.keys(answers).length;

  return (
    <div className="panel">
      <div className="quiz-bar">
        <div>
          Megválaszolva: {answered} / {questions.length}
        </div>
        {timed && (
          <div className={`timer ${remaining < 60 ? 'warn' : ''}`}>⏱ {formatTime(remaining)}</div>
        )}
        <button className="primary" onClick={submit}>
          Beadás
        </button>
      </div>

      <div className="quiz-list">
        {questions.map((q, i) => (
          <div key={q.id} className="quiz-q">
            <div className="quiz-q-head">
              <span className="review-num">{i + 1}.</span>
              <span className="review-topic">{q.topicLabel}</span>
            </div>
            <div className="quiz-statement">{q.statement}</div>
            <div className="tf-buttons">
              <button
                className={`tf ${answers[q.id] === true ? 'sel' : ''}`}
                onClick={() => setAnswer(q.id, true)}
              >
                IGAZ
              </button>
              <button
                className={`tf ${answers[q.id] === false ? 'sel' : ''}`}
                onClick={() => setAnswer(q.id, false)}
              >
                HAMIS
              </button>
              {answers[q.id] !== undefined && (
                <button
                  className="tf clear"
                  onClick={() =>
                    setQuiz((prev) => {
                      const na = { ...prev.answers };
                      delete na[q.id];
                      return { ...prev, answers: na };
                    })
                  }
                >
                  törlés
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <button className="primary big" onClick={submit}>
        Beadás és kiértékelés
      </button>
    </div>
  );
}
