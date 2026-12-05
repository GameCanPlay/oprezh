// A teljes ZH 1. része: 15 igaz-hamis, 10 perc, +1 / −0,5 / 0 (a TrueFalseQuiz szabályai és jelölései).
import { formatTime } from './useCountdown.js';

export function Part1Quiz({ questions, answers, onAnswer, onSubmit, remaining }) {
  const answered = questions.filter((q) => answers[q.id] !== undefined).length;
  return (
    <>
      <div className="quiz-bar">
        <div>
          1. rész · Megválaszolva: {answered} / {questions.length}
        </div>
        <div className={`timer ${remaining < 60 ? 'warn' : ''}`}>⏱ {formatTime(remaining)}</div>
        <button className="primary" onClick={onSubmit}>
          Beadás
        </button>
      </div>

      <div className="quiz-list">
        {questions.map((q, i) => (
          <div key={q.id} className="quiz-q" data-qid={q.id}>
            <div className="quiz-q-head">
              <span className="review-num">{i + 1}.</span>
              <span className="review-topic">{q.topicLabel}</span>
            </div>
            <div className="quiz-statement">{q.statement}</div>
            <div className="tf-buttons">
              <button className={`tf ${answers[q.id] === true ? 'sel' : ''}`} onClick={() => onAnswer(q.id, true)}>
                IGAZ
              </button>
              <button className={`tf ${answers[q.id] === false ? 'sel' : ''}`} onClick={() => onAnswer(q.id, false)}>
                HAMIS
              </button>
              {answers[q.id] !== undefined && (
                <button className="tf clear" onClick={() => onAnswer(q.id, undefined)}>
                  törlés
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <button className="primary big" onClick={onSubmit}>
        Az 1. rész beadása
      </button>
    </>
  );
}

export function Part1Review({ questions, answers }) {
  return (
    <div className="review">
      {questions.map((q, i) => {
        const a = answers[q.id];
        const correct = a === q.answer;
        const state = a === undefined ? 'skip' : correct ? 'ok' : 'bad';
        return (
          <div key={q.id} className={`review-item ${state}`} data-qid={q.id}>
            <div className="review-head">
              <span className="review-num">{i + 1}.</span>
              <span className="review-topic">{q.topicLabel}</span>
              <span className="review-verdict">
                {a === undefined ? 'nincs válasz (0)' : correct ? 'helyes (+1)' : 'hibás (−0.5)'}
              </span>
            </div>
            <div className="review-statement">{q.statement}</div>
            <div className="review-answer">
              Helyes válasz: <strong>{q.answer ? 'IGAZ' : 'HAMIS'}</strong>
              {a !== undefined && <> · a te válaszod: {a ? 'IGAZ' : 'HAMIS'}</>}
            </div>
            {q.explanation && q.explanation !== '-' && <div className="review-expl">Indoklás: {q.explanation}</div>}
          </div>
        );
      })}
    </div>
  );
}
