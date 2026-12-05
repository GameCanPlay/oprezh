// Egy számolós (ütemezés, lapcsere, holtpont) vagy laptábla-feladat a ZH-szimulációban: a feladat
// szövege és a gyakorlók beviteli elemei. Kiértékeléskor (fields) a bevitel letiltva, mezőnkénti ✓/✗-tel.
// A valódi ZH-feladat Moodle-adatai (beadott válaszok, megjegyzések) itt nem látszanak.
import { useMemo } from 'react';
import { levelLabel } from '../../engine/scheduling.js';
import { deadlockTasks, formatValue, LAPTABLA_LABELS } from '../../engine/answers.js';
import { analyzeFigure } from '../../engine/laptabla.js';
import { deadlockResources } from '../../engine/zhgen.js';
import { calcExpected } from '../../engine/zh2.js';
import { QuestionInput } from '../SchedulingPractice.jsx';
import { ActionsInput } from '../PagingPractice.jsx';
import { DeadlockQuestion } from '../DeadlockPractice.jsx';
import { AnswerInput } from '../LaptablaPractice.jsx';
import PageTableFigure from '../PageTableFigure.jsx';

function taskLabel(t) {
  const l = String(t.label ?? t.id);
  return l.startsWith('[') ? l : `${l}[${t.arrival},${t.burst}]`;
}

function levelOptionsOf(task) {
  const cfg = task.config || {};
  if (task.algorithm === 'mfq') return [...(cfg.quantums || [2, 4]).map((q) => `RR[${q}]`), 'FCFS'];
  if (task.algorithm === 'multilevel') return (cfg.levels || []).map(levelLabel);
  return [];
}

function formatExpected(practice, q, v) {
  if (practice === 'deadlock' && q.type === 'lastResourceOp') return `${v.round}. kör, ${v.task}, ${v.res}`;
  if (practice === 'deadlock' && q.type === 'roundOps') {
    return Object.entries(v).map(([t, op]) => `${t}: ${op === '0' ? '0 (noop)' : op}`).join(', ');
  }
  if (practice === 'laptabla' && v && typeof v === 'object') {
    return Object.entries(v).map(([k, x]) => `${LAPTABLA_LABELS[k] ?? k}: ${formatValue(x)}`).join(', ');
  }
  if (q.format === 'text' && Array.isArray(v)) return v.join('');
  return formatValue(v);
}

export default function CalcTask({ item, value, onChange, detail }) {
  const { practice, task } = item;
  const expected = useMemo(() => calcExpected(item), [item]);
  const v = value || {};
  const set = (qid, x) => onChange({ ...v, [qid]: x });
  const reviewing = !!detail;

  const extra = useMemo(() => {
    if (practice === 'deadlock') return { tasks: deadlockTasks(task), resources: deadlockResources(task) };
    if (practice === 'laptabla') return { devices: analyzeFigure(task.figure).devices };
    if (practice === 'scheduling') return { levelOptions: levelOptionsOf(task) };
    return {};
  }, [practice, task]);

  const input = ({ q, expected: exp }) => {
    const fields = detail?.[q.id];
    const val = v[q.id];
    const change = (x) => set(q.id, x);
    if (practice === 'scheduling') {
      return <QuestionInput q={q} tasks={task.tasks} levelOptions={extra.levelOptions} value={val} onChange={change} fields={fields} />;
    }
    if (practice === 'paging') {
      return <ActionsInput q={q} sample={task} expected={exp} value={val} onChange={change} fields={fields} />;
    }
    if (practice === 'deadlock') {
      return (
        <DeadlockQuestion
          q={q}
          tasks={extra.tasks}
          resources={extra.resources}
          value={val}
          onChange={change}
          fields={fields}
          round={q.round}
        />
      );
    }
    return <AnswerInput q={q} devices={extra.devices} value={val} onChange={change} fields={fields} />;
  };

  return (
    <div className="zh-calc">
      <div className="zh-calc-title">{task.title}</div>
      <p className="sample-text">{task.text}</p>

      {practice === 'scheduling' && (
        <div className="zh-task-list">
          {task.tasks.map((t) => (
            <span key={t.id} className="token">
              {taskLabel(t)}
            </span>
          ))}
        </div>
      )}
      {practice === 'paging' && (
        <p className="small muted">
          {task.frames} keret · hivatkozások: <strong>{task.refs.join(' ')}</strong>
        </p>
      )}
      {practice === 'deadlock' && (
        <div className="table-scroll">
          <table className="task-table zh-deadlock-table">
            <tbody>
              {extra.tasks.map((t) => (
                <tr key={t.id}>
                  <th>{t.id}</th>
                  {t.ops.map((op, i) => (
                    <td key={i}>{op.trim()}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {practice === 'laptabla' && <PageTableFigure figure={task.figure} />}

      <fieldset className="zh-fieldset" disabled={reviewing}>
        {expected.map((e) => (
          <div key={e.q.id} className="question-block" data-qid={e.q.id}>
            <div className="question-prompt">{e.q.prompt}</div>
            {input(e)}
          </div>
        ))}
      </fieldset>

      {reviewing && (
        <div className="zh-calc-answers small">
          {expected.map(({ q, expected: exp }) => (
            <div key={q.id} className="review-answer">
              <span className="muted">{q.prompt}</span> <strong>{formatExpected(practice, q, exp)}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
