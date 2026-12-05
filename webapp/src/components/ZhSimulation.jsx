// ZH-szimuláció: véletlen 2. rész a korábbi feladatsorok összetételével (engine/zh2.js), valódi és
// kapcsolható generált számolós feladatokkal; teljes ZH-nál előtte az 1. rész (15 igaz-hamis) a
// 8 pontos kapuval, a végén a 60%-os és 40%-os küszöb szerinti eredmény. Lustán töltődik be.
import { useCallback, useMemo, useState } from 'react';
import samples from '../data/samples.json';
import fsBank from '../data/feladatsor.json';
import tfBank from '../data/questions.json';
import fsSources from '../../scripts/sources/feladatsor_questions.json';
import {
  buildExam,
  gradeExam,
  gradeTrueFalsePart,
  pickPart1,
  zhVerdict,
  PART1_SECONDS,
  PART2_SECONDS,
  PART1_SIZE,
  PART1_GATE,
  PART1_PASS_RATIO,
  TOTAL_PASS_RATIO,
  PART2_SCALE_MAX,
  scalePart2,
} from '../engine/zh2.js';
import { isAnswered, formatPoints } from '../engine/feladatsor.js';
import useCountdown, { formatTime } from './zh/useCountdown.js';
import { Part1Quiz, Part1Review } from './zh/Part1.jsx';
import ExamItem from './zh/ExamItem.jsx';

const DATA = { samples, fsBank, tfBank, fsSources };
const newSeed = () => 1 + Math.floor(Math.random() * 999999);
const pts = (x) => formatPoints(x);

function hasValue(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.some(hasValue);
  if (typeof v === 'object') return Object.values(v).some(hasValue);
  return true;
}

function itemAnswered(item, response) {
  if (item.kind === 'fs') return isAnswered(item.q, response ?? null);
  if (item.kind === 'tf') return response === true || response === false;
  return hasValue(response);
}

const scrollTop = () => window.scrollTo(0, 0);

export default function ZhSimulation() {
  const [mode, setMode] = useState('part2'); // 'part2' | 'full'
  const [generated, setGenerated] = useState(true);
  // phase: setup | part1 | part1-result | part2 | result
  const [s, setS] = useState({ phase: 'setup' });

  const start = () => {
    const seed = newSeed();
    const exam = buildExam(DATA, { seed, generated });
    const base = { seed, mode, exam, responses: {}, p1: null, part1: null, answers1: {} };
    if (mode === 'full') {
      const part1 = pickPart1(tfBank, seed, exam.items.filter((it) => it.kind === 'tf').map((it) => it.tf.statement));
      setS({ ...base, phase: 'part1', part1, deadline: Date.now() + PART1_SECONDS * 1000 });
    } else {
      setS({ ...base, phase: 'part2', deadline: Date.now() + PART2_SECONDS * 1000 });
    }
    scrollTop();
  };

  const submitPart1 = useCallback(() => {
    setS((st) => {
      if (st.phase !== 'part1') return st;
      return { ...st, phase: 'part1-result', deadline: null, p1: gradeTrueFalsePart(st.part1, st.answers1) };
    });
    scrollTop();
  }, []);

  const startPart2 = () => {
    setS((st) => ({ ...st, phase: 'part2', deadline: Date.now() + PART2_SECONDS * 1000 }));
    scrollTop();
  };

  const submitPart2 = useCallback(() => {
    setS((st) => (st.phase === 'part2' ? { ...st, phase: 'result', deadline: null } : st));
    scrollTop();
  }, []);

  const onExpire = s.phase === 'part1' ? submitPart1 : submitPart2;
  const remaining = useCountdown(s.phase === 'part1' || s.phase === 'part2' ? s.deadline : null, onExpire);

  const grades = useMemo(() => (s.phase === 'result' ? gradeExam(s.exam, s.responses) : null), [s.phase, s.exam, s.responses]);

  if (s.phase === 'setup') {
    return (
      <div className="panel zh-setup">
        <h1>ZH-szimuláció</h1>
        <p className="muted">
          Véletlen ZH 2. rész egy korábbi (2024–2025-ös) feladatsor összetételével: ugyanannyi és ugyanolyan
          típusú feladat (ütemezés, lapcsere, holtpont, laptábla, kitöltős, legördülős, behúzós,
          feleletválasztós, sorrend, kódösszeállítás, igaz-hamis), a helyükön a bank feladataival. Minden
          feladatnál látszik, hogy valódi korábbi ZH-feladat-e (forrással) vagy generált.
        </p>

        <div className="setup">
          <div className="setup-row zh-modes" role="radiogroup" aria-label="Mód">
            <label>
              <input type="radio" name="zh-mode" value="part2" checked={mode === 'part2'} onChange={() => setMode('part2')} /> Csak a 2.
              rész — 30 perc
            </label>
            <label>
              <input type="radio" name="zh-mode" value="full" checked={mode === 'full'} onChange={() => setMode('full')} /> Teljes ZH —
              1. rész 10 perc + 2. rész 30 perc
            </label>
          </div>
          <div className="setup-row">
            <label>
              <input
                type="checkbox"
                className="zh-generated-toggle"
                checked={generated}
                onChange={(e) => setGenerated(e.target.checked)}
              />{' '}
              Generált számolós feladatok is (kb. a számolós feladatok fele)
            </label>
          </div>
          <ul className="zh-rules small muted">
            <li>2. rész: 30 perc, nincs negatív pont; a több mezőből álló feladat arányos részpontot kap.</li>
            <li>
              Teljes ZH: előbb az 1. rész ({PART1_SIZE} igaz-hamis, 10 perc, +1 / −0,5 / 0 pont). Az egészre kerekített{' '}
              {PART1_GATE} pont alatt a 2. rész nem kezdhető el.
            </li>
            <li>
              Megfelelt: az 1. rész min. {PART1_PASS_RATIO * 100}%-a és a teljes ZH min. {TOTAL_PASS_RATIO * 100}%-a (a két
              rész pontjainak összege).
            </li>
          </ul>
          <button className="primary big" onClick={start}>
            ZH indítása
          </button>
        </div>
      </div>
    );
  }

  const { exam, seed } = s;

  if (s.phase === 'part1') {
    return (
      <div className="panel zh-part1" data-seed={seed}>
        <Part1Quiz
          questions={s.part1}
          answers={s.answers1}
          remaining={remaining ?? 0}
          onSubmit={submitPart1}
          onAnswer={(id, v) =>
            setS((st) => {
              const a = { ...st.answers1 };
              if (v === undefined) delete a[id];
              else a[id] = v;
              return { ...st, answers1: a };
            })
          }
        />
      </div>
    );
  }

  if (s.phase === 'part1-result') {
    const { p1 } = s;
    const rounded = Math.round(p1.score);
    const v = zhVerdict(p1.score, 0, exam.maxPoints);
    return (
      <div className="panel zh-part1-result" data-seed={seed}>
        <h1>1. rész: eredmény</h1>
        <div className={`result-banner ${v.gateOk ? 'pass' : 'fail'}`}>
          <div className="result-score">
            {p1.score.toFixed(1)} / {p1.max} pont (kerekítve {rounded})
          </div>
          <div>
            {v.gateOk
              ? 'Elérted a 8 pontot, a 2. rész elkezdhető.'
              : `A 2. részt nem kezdheted el (az egészre kerekített 1. rész-pont ${PART1_GATE} alatt van).`}
          </div>
        </div>
        <p className="muted">Nyers pont (negatívval): {p1.raw.toFixed(1)}. Az eredmény nem mehet 0 alá.</p>
        {v.gateOk && !v.part1Ok && (
          <p className="sample-warn zh-warn">
            Figyelem: a megfelelt szinthez az 1. rész min. 60%-a ({PART1_PASS_RATIO * PART1_SIZE} pont) kell, ezt már nem
            érheted el. A 2. részt gyakorlásként megírhatod.
          </p>
        )}
        {v.gateOk ? (
          <button className="primary big zh-start-part2" onClick={startPart2}>
            2. rész indítása
          </button>
        ) : (
          <div className="result-banner fail zh-final">
            <div className="result-score">Végeredmény: Nem felelt meg</div>
          </div>
        )}
        <h2>Az 1. rész kiértékelése</h2>
        <Part1Review questions={s.part1} answers={s.answers1} />
        <button className="primary big" onClick={() => setS({ phase: 'setup' })}>
          Új ZH
        </button>
      </div>
    );
  }

  if (s.phase === 'part2') {
    const answered = exam.items.filter((it) => itemAnswered(it, s.responses[it.key])).length;
    return (
      <div className="panel zh-part2" data-seed={seed} data-template={exam.template.label}>
        <div className="quiz-bar">
          <div>
            2. rész · Megválaszolva: {answered} / {exam.items.length}
          </div>
          <div className={`timer ${(remaining ?? 0) < 60 ? 'warn' : ''}`}>⏱ {formatTime(remaining ?? 0)}</div>
          <button className="primary" onClick={submitPart2}>
            Beadás
          </button>
        </div>
        <p className="muted small zh-template">
          Összetétel: {exam.template.label} feladatsora · {exam.items.length} feladat · a feladatok pontjainak
          összege {pts(exam.maxPoints)}, az eredményt a végén {PART2_SCALE_MAX} pontra skálázzuk
        </p>
        <div className="quiz-list">
          {exam.items.map((it) => (
            <ExamItem
              key={it.key}
              item={it}
              response={s.responses[it.key]}
              onChange={(v) => setS((st) => ({ ...st, responses: { ...st.responses, [it.key]: v } }))}
            />
          ))}
        </div>
        <button className="primary big" onClick={submitPart2}>
          Beadás és kiértékelés
        </button>
      </div>
    );
  }

  // result
  const { earned, max } = grades;
  const pct = max ? (earned / max) * 100 : 0;
  const scaled = scalePart2(earned, max);
  const counts = { helyes: 0, reszben: 0, hibas: 0, 'nincs-valasz': 0 };
  grades.grades.forEach((g) => counts[g.status]++);
  const full = s.mode === 'full';
  const v = full ? zhVerdict(s.p1.score, earned, max) : null;
  const mark = (ok) => (ok ? '✓' : '✗');

  return (
    <div className="panel zh-result" data-seed={seed}>
      <h1>{full ? 'A ZH eredménye' : '2. rész: eredmény'}</h1>
      {full && (
        <div className="table-scroll">
          <table className="task-table zh-summary">
            <tbody>
              <tr>
                <th>1. rész</th>
                <td>
                  {s.p1.score.toFixed(1)} / {PART1_SIZE}
                </td>
                <td className={v.part1Ok ? 'field-ok' : 'field-bad'} data-row="part1">
                  {mark(v.part1Ok)} min. 60% ({PART1_PASS_RATIO * PART1_SIZE} pont)
                </td>
              </tr>
              <tr>
                <th>2. rész</th>
                <td>
                  {pts(v.p2Scaled)} / {PART2_SCALE_MAX}
                  <div className="muted small">nyers: {pts(earned)} / {pts(max)}</div>
                </td>
                <td className="muted">nincs külön küszöb</td>
              </tr>
              <tr>
                <th>Összesen</th>
                <td>
                  {pts(v.total)} / {pts(v.totalMax)}
                </td>
                <td className={v.totalOk ? 'field-ok' : 'field-bad'} data-row="total">
                  {mark(v.totalOk)} min. 40% ({pts(TOTAL_PASS_RATIO * v.totalMax)} pont)
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {full && (
        <div className={`result-banner ${v.passed ? 'pass' : 'fail'} zh-final`}>
          <div className="result-score">Végeredmény: {v.passed ? 'Megfelelt' : 'Nem felelt meg'}</div>
        </div>
      )}
      <div className="result-banner fs-banner zh-part2-banner">
        <div className="result-score">
          2. rész: {pts(scaled)} / {PART2_SCALE_MAX} pont ({pct.toFixed(0)}%)
        </div>
        <div className="muted small">
          A feladatok nyers pontja {pts(earned)} / {pts(max)}; ez {PART2_SCALE_MAX} pontos skálán {pts(scaled)}.
        </div>
        <div>
          Helyes: {counts.helyes} · Részben helyes: {counts.reszben} · Helytelen: {counts.hibas} · Nincs megválaszolva:{' '}
          {counts['nincs-valasz']}
        </div>
      </div>
      <p className="muted small zh-template">Összetétel: {exam.template.label} feladatsora</p>

      <div className="review">
        {exam.items.map((it, i) => (
          <ExamItem key={it.key} item={it} response={s.responses[it.key]} grade={grades.grades[i]} />
        ))}
      </div>

      {full && (
        <details className="zh-part1-details">
          <summary>Az 1. rész kiértékelése</summary>
          <Part1Review questions={s.part1} answers={s.answers1} />
        </details>
      )}

      <button className="primary big" onClick={() => setS({ phase: 'setup' })}>
        Új ZH
      </button>
    </div>
  );
}
