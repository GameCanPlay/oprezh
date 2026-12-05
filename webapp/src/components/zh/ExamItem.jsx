// A ZH-szimuláció 2. részének egy feladata: fejléc (sorszám, típus, pont, eredet-jelvény) és törzs
// kitöltéshez vagy kiértékeléshez (grade megadva).
import QuestionBody from '../feladatsor/QuestionBody.jsx';
import { TYPE_LABELS, STATUS, ReviewParts, ReviewText, verdictText } from '../FeladatsorPractice.jsx';
import { formatPoints } from '../../engine/feladatsor.js';
import CalcTask from './CalcTask.jsx';

const CALC_LABELS = { scheduling: 'Ütemezés', paging: 'Lapcsere', deadlock: 'Holtpont', laptabla: 'Laptábla' };

export function itemTypeLabel(item) {
  if (item.kind === 'fs') return TYPE_LABELS[item.q.type];
  if (item.kind === 'tf') return 'Igaz-hamis';
  return CALC_LABELS[item.practice];
}

export const sourceText = (s) => `${s.label}, ${s.q}. kérdés`;

export function OriginBadge({ item }) {
  if (item.origin === 'generated') {
    return (
      <span className="zh-origin generated" data-origin="generated">
        Generált feladat
      </span>
    );
  }
  return (
    <span className="zh-origin real" data-origin="real">
      Valódi ZH-feladat · {item.sources.map(sourceText).join(' · ')}
    </span>
  );
}

function topicOf(item) {
  if (item.kind === 'fs') return item.q.topicLabel;
  if (item.kind === 'tf') return item.tf.topicLabel;
  return null;
}

function calcVerdict(grade) {
  const st = STATUS[grade.status].label;
  const pts = `${formatPoints(grade.earned)}/${formatPoints(grade.max)} pont`;
  if (grade.status === 'nincs-valasz') return `${st} · ${pts}`;
  return `${st} · ${grade.good}/${grade.total} mező jó · ${pts}`;
}

function TfBody({ item, response, onChange, grade }) {
  const { tf } = item;
  if (grade) {
    return (
      <>
        <div className="review-statement">{tf.statement}</div>
        <div className="review-answer">
          Helyes válasz: <strong>{tf.answer ? 'IGAZ' : 'HAMIS'}</strong>
          {grade.detail.given !== null && <> · a te válaszod: {grade.detail.given ? 'IGAZ' : 'HAMIS'}</>}
        </div>
        {tf.explanation && <div className="review-expl">Indoklás: {tf.explanation}</div>}
      </>
    );
  }
  return (
    <>
      <div className="quiz-statement">{tf.statement}</div>
      <div className="tf-buttons">
        <button className={`tf ${response === true ? 'sel' : ''}`} onClick={() => onChange(true)}>
          IGAZ
        </button>
        <button className={`tf ${response === false ? 'sel' : ''}`} onClick={() => onChange(false)}>
          HAMIS
        </button>
        {(response === true || response === false) && (
          <button className="tf clear" onClick={() => onChange(undefined)}>
            törlés
          </button>
        )}
      </div>
    </>
  );
}

export default function ExamItem({ item, response, onChange, grade }) {
  const topic = topicOf(item);
  const reviewing = !!grade;
  const cls = reviewing ? `review-item ${STATUS[grade.status].cls}` : 'quiz-q fs-q';
  let verdict = null;
  if (reviewing) {
    if (item.kind === 'fs') verdict = verdictText(item.q, grade.detail);
    else if (item.kind === 'calc') verdict = calcVerdict(grade);
    else verdict = `${STATUS[grade.status].label} · ${formatPoints(grade.earned)}/${formatPoints(grade.max)} pont`;
  }

  return (
    <div
      className={`${cls} zh-item`}
      data-key={item.key}
      data-kind={item.kind}
      data-origin={item.origin}
      data-status={grade?.status}
      data-earned={grade?.earned}
    >
      <div className={`${reviewing ? 'review-head' : 'quiz-q-head'} fs-head zh-head`}>
        <span className="review-num">{item.num}.</span>
        <span className="fs-type">{itemTypeLabel(item)}</span>
        {topic && <span className="review-topic">{topic}</span>}
        {!reviewing && <span className="fs-points muted">{formatPoints(item.points)} pont</span>}
        {item.kind === 'fs' && item.q.uncertain && <span className="fs-uncertain-tag">bizonytalan válasz</span>}
        {reviewing && <span className="review-verdict">{verdict}</span>}
      </div>
      <div className="zh-origin-row">
        <OriginBadge item={item} />
      </div>

      {item.kind === 'fs' &&
        (reviewing ? (
          <>
            <ReviewText q={item.q} />
            <ReviewParts q={item.q} grade={grade.detail} />
            {item.q.explanation && <div className="review-expl">Indoklás: {item.q.explanation}</div>}
          </>
        ) : (
          <QuestionBody q={item.q} response={response ?? null} displayOrder={item.displayOrder} onChange={onChange} />
        ))}
      {item.kind === 'tf' && <TfBody item={item} response={response} onChange={onChange} grade={grade} />}
      {item.kind === 'calc' && <CalcTask item={item} value={response} onChange={onChange} detail={grade?.detail} />}
    </div>
  );
}
