// Oktató témakör: holtpont. Altémák: lépésenkénti lefutás a ZH-szabályokkal (2024-zh-8) és az
// erőforrás-foglalási gráf + körkeresés (Ea08 21. dia). Bemenet: a gyakorló sorformátuma
// (soronként egy taszk: `T1,+R1,0,-R1`). Mindkét altéma a ZH-szabályokkal fut.
import { simulateDeadlock, parseTaskLine } from '../../../engine/deadlock.js';
import { explainDeadlock } from '../../../engine/explain/deadlock.js';
import { toTaskLine } from '../../../engine/answers.js';
import samplesData from '../../../data/samples.json';
import { sourceLabel } from '../../PracticeShared.jsx';
import RagGraph from '../RagGraph.jsx';

const SAMPLES = samplesData.deadlock;
const sampleOf = (id) => SAMPLES.find((s) => s.id === id);
const RULES = 'zh';

const EA08_21 = ['T1,+R3,+R1,-R1,-R3', 'T2,+R1,+R2,-R2,-R1', 'T3,+R2,+R3,-R3,-R2'];

// ---- Bemenet: szöveg <-> taszksorok ----

const OP_RE = /^(0|[+-](R\d+|[A-Za-z]\w*))$/;

function parseLines(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: 'Adj meg legalább egy taszkot (soronként egy, pl. T1,+R1,0,-R1)!' };
  if (lines.length > 8) return { error: 'Legfeljebb 8 taszkot kezel a kidolgozott példa.' };
  const out = [];
  const ids = new Set();
  for (const raw of lines) {
    const line = toTaskLine(raw);
    const t = parseTaskLine(line);
    if (!t || !t.ops.length) return { error: `Hibás sor: „${raw}”. Formátum: T1,+R1,0,-R1 (azonosító, majd a műveletek vesszővel).` };
    if (ids.has(t.id)) return { error: `A(z) ${t.id} azonosító kétszer szerepel.` };
    if (t.ops.length > 12) return { error: `${t.id}: legfeljebb 12 műveletet kezel a kidolgozott példa.` };
    const bad = t.ops.find((o) => !OP_RE.test(o));
    if (bad !== undefined) return { error: `${t.id}: hibás művelet: „${bad}”. Művelet: +R1 (foglalás), -R1 (felszabadítás) vagy 0.` };
    ids.add(t.id);
    out.push(line);
  }
  return { lines: out };
}

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

// 3–4 taszk, 3–5 művelet R1–R3-ból: csak nem birtokolt erőforrást foglal, csak birtokoltat szabadít
// fel, néha 0.
function randomTasks() {
  const n = randInt(3, 4);
  return Array.from({ length: n }, (_, i) => {
    const held = new Set();
    const ops = [];
    const len = randInt(3, 5);
    while (ops.length < len) {
      const free = ['R1', 'R2', 'R3'].filter((r) => !held.has(r));
      const roll = Math.random();
      if (roll < 0.15 && ops.length > 0) ops.push('0');
      else if (held.size && (roll < 0.5 || !free.length)) {
        const r = pick([...held]);
        held.delete(r);
        ops.push(`-${r}`);
      } else {
        const r = pick(free);
        held.add(r);
        ops.push(`+${r}`);
      }
    }
    return [`T${i + 1}`, ...ops].join(',');
  });
}

const resourcesOf = (tasks) =>
  [...new Set(tasks.flatMap((t) => t.ops.filter((o) => o !== '0').map((o) => o.replace(/^[+-]\s*/, ''))))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

// ---- Megjelenítés ----

function StepView({ step }) {
  const queues = step.queues || {};
  return (
    <div className="okt-step-body">
      <RagGraph
        tasks={step.taskIds}
        resources={step.resources}
        owner={step.owner}
        waitingFor={step.waitingFor}
        cycle={step.cycle}
        finished={step.finished}
      />
      <p className="small muted okt-legend">
        A gráf a kör végi állapot. Vastag nyíl: foglalás (erőforrás felől a birtokos taszk felé), vékony
        szaggatott nyíl: kérés (a várakozó taszk felől az erőforrás felé). Piros: a körkörös várakozás
        élei; halvány taszk: már befejeződött.
      </p>
      <div className="okt-table-box">
        <table className="okt-dl-table">
          <thead>
            <tr>
              <th>Taszk</th>
              <th>Művelet a körben</th>
              <th>Birtokol</th>
              <th>Vár erre</th>
            </tr>
          </thead>
          <tbody>
            {step.taskIds.map((t) => (
              <tr key={t}>
                <td>{t}</td>
                <td>{step.ops[t] === '0' ? '0 (egyéb)' : step.ops[t] ?? ''}</td>
                <td>{step.held[t]?.length ? step.held[t].join(', ') : '-'}</td>
                <td>{step.waitingFor[t] ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="okt-table-box">
        <table className="okt-dl-table">
          <thead>
            <tr>
              <th>Erőforrás</th>
              <th>Birtokos</th>
              <th>FIFO-sor</th>
            </tr>
          </thead>
          <tbody>
            {step.resources.map((r) => (
              <tr key={r}>
                <td>{r}</td>
                <td>{step.owner[r] ?? 'szabad'}</td>
                <td>{queues[r]?.length ? queues[r].join(', ') : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="okt-lines">
        {step.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

function FinalView({ final }) {
  const op = final.lastResourceOp;
  return (
    <div className="okt-final-body">
      <p className="okt-result-line">
        <strong>Holtpont:</strong> {final.deadlock ? 'Igen' : 'Nem'}
      </p>
      <p className="okt-result-line">
        <strong>Körkörös várakozás:</strong> {final.cycleTasks.length ? final.cycleTasks.join(', ') : 'nincs'}
      </p>
      <p className="okt-result-line">
        <strong>Utolsó erőforrásművelet:</strong>{' '}
        {op ? `${op.round}. kör, ${op.task}, ${op.res}` : 'nincs erőforrásművelet'}
      </p>
      <ul className="okt-lines">
        <li>
          {final.deadlock
            ? `A rendszer a(z) ${final.rounds}. kör végén áll le; holtpontnál az utolsó erőforrásművelet a kört lezáró kérés.`
            : `A lefutás ${final.rounds} körig tart (a taszkok exitje is egy-egy kör).`}
        </li>
      </ul>
    </div>
  );
}

// ---- Altéma-gyár ----
// spec: { id, title, Intro, example (sorok), sampleId?, exampleSource, exampleText? }
function deadlockSubtopic(spec) {
  return {
    id: spec.id,
    title: spec.title,
    Intro: spec.Intro,
    example: { tasks: spec.example },
    sampleId: spec.sampleId,
    exampleSource: spec.exampleSource,
    exampleText: spec.exampleText,
    dataLabel: 'Taszkok (soronként egy, pl. T1,+R1,0,-R1):',
    params: [],
    toText: (data) => data.tasks.join('\n'),
    parseText: (text) => {
      const r = parseLines(text);
      return r.error ? { error: r.error } : { data: { tasks: r.lines } };
    },
    random: () => ({ tasks: randomTasks() }),
    practice: (data) => ({ tasks: data.tasks, rules: RULES }),
    run: (data) => {
      const tasks = data.tasks.map(parseTaskLine);
      const result = simulateDeadlock(tasks, { rules: RULES, trace: true });
      const explained = explainDeadlock(tasks, result, RULES);
      const taskIds = tasks.map((t) => t.id);
      const resources = resourcesOf(tasks);
      return {
        steps: explained.steps.map((s) => ({ ...s, taskIds, resources })),
        final: explained.final,
      };
    },
    StepView,
    FinalView,
  };
}

// ---- Szövegdobozok ----

const Rule = ({ children, title = 'ZH-szabály / tankönyvi eltérés' }) => (
  <div className="okt-rule">
    <strong>{title}</strong>
    <div>{children}</div>
  </div>
);

const Sources = ({ children }) => <p className="small muted okt-sources">Forrás: {children}</p>;

const Notation = () => (
  <p className="small okt-notation">
    <span className="muted">ZH-jelölés: </span>
    <code>+R1</code> az R1 lefoglalása, <code>-R1</code> a felszabadítása, <code>0</code> egyéb
    művelet (a Moodle-ben „noop”). Minden erőforrásból egy példány van; a taszkok utolsó művelete az{' '}
    <code>exit</code>, ezt a feladat nem írja ki, de egy kört igényel.
  </p>
);

const ZhRules = () => (
  <ol className="okt-rule-list">
    <li>Egy körben (ütemben) a taszkok T1, T2, … sorrendben lépnek egyet; a blokkolt taszk nem lép.</li>
    <li>Foglalt erőforrásnál a taszk blokkolódik, és beáll az erőforrás FIFO-sorába.</li>
    <li>
      Felszabadításkor (<code>-R</code> vagy exit) a sor első taszkja <strong>azonnal</strong> megkapja az
      erőforrást. Ha ebben a körben még nem volt soron, a saját sorrakerülésekor már a következő
      utasítását hajtja végre.
    </li>
    <li>Minden kör végén körkeresés: ha a „ki kire vár” gráfban kör van, holtpont alakult ki, a rendszer leáll.</li>
    <li>Utolsó erőforrásművelet: az utolsó végrehajtott vagy megkezdett <code>+R</code>/<code>-R</code> (az exit nem számít); holtpontnál a kört lezáró kérés.</li>
  </ol>
);

// ---- Altémák ----

const zhSample = sampleOf('2024-zh-8');
const stepsSub = deadlockSubtopic({
  id: 'lefutas',
  title: 'Lépésenkénti lefutás (ZH-szabályok)',
  sampleId: zhSample.id,
  example: zhSample.tasks.map(toTaskLine),
  exampleSource: `${sourceLabel(zhSample.source)} – ${zhSample.title} (korábbi ZH-feladat)`,
  exampleText: zhSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Körönkénti szimuláció.</strong> A ZH-feladat taszkonként egy utasítássort ad, és azt
        kérdezi, mi történik egy adott körben, kialakul-e holtpont, és melyik az utolsó erőforrásművelet.
        A szabályok:
      </p>
      <ZhRules />
      <Notation />
      <Rule>
        <p>
          <strong>ZH-szabály:</strong> a fenti szabályok a 2025-ös ZH 11., a 2024-es ZH 8. és a 2024-es
          I. turnus 3. feladatának szövegéből származnak; a Moodle-jelek ezt igazolják. A 2024-es ZH 8.
          feladatán a ZH-szabály az 5. kör végén jelez holtpontot (T2, T3); az egyszerű szabály (a
          várakozó csak a saját sorrakerülésekor kapja meg az erőforrást, holtpont csak előrehaladás
          nélküli körben) a 6. körben jelezne, ami a Moodle szerint hibás.
        </p>
        <p>
          <strong>Tankönyvi eltérés:</strong> az Ea08 26. diájának feladata (T1,+R4,+R2,+R1,-R2,+R3 /
          T2,+R2,-R2,0 / T3,+R3,+R2,+R1,-R2 / T4,+R3,-R3,+R4,+R1) a ZH-szabályokkal lépésről lépésre a
          dián látható lefutást adja: a 2. körben T2 felszabadítja R2-t, és T1 azonnal megkapja, ezért T3
          R2-re vár; a 4. körben T2 befejeződik; az 5. körben T1 R3-ra várna, és ez kört zár (T1, T3). A
          dia ezt előrejelzésként írja („T1 would cause deadlock by waiting for R3”), a ZH viszont a kérést
          végrehajtottnak veszi: az utolsó erőforrásművelet az 5. kör, T1, R3, és a kör végi körkeresés
          jelez. Az egyszerű szabállyal ugyanez a feladat a 2. körben T3-nak adja R2-t, és holtpont
          nélkül, 11 kör alatt fut le.
        </p>
      </Rule>
      <Sources>Ea08, 26. dia (holtpontdetektálás erőforrás-allokációs gráffal, feladatmegoldás), 23. dia (a holtpont feltételei)</Sources>
    </>
  ),
});

const ragSub = deadlockSubtopic({
  id: 'graf',
  title: 'Erőforrás-foglalási gráf és körkeresés',
  example: EA08_21,
  exampleSource: 'az Ea08 21. diájának példája (T1, T2, T3 egyszerre indul), ZH-szabályokkal',
  Intro: () => (
    <>
      <p>
        <strong>Erőforrás-foglalási gráf.</strong> A csomópontok a taszkok és az erőforrások. Foglalás él
        mutat az erőforrástól a birtokos taszk felé, kérés él a várakozó taszktól az erőforrás felé (az
        Ea08 21. diájának jelölése). Egypéldányos erőforrásoknál a gráfban lévő kör holtpontot jelent.
      </p>
      <p>
        <strong>Körkeresés.</strong> Az élekből a „ki kire vár” gráf: Ti {'->'} Tj, ha Ti olyan erőforrásra
        vár, amelyet Tj birtokol. Kör: Ti a Ti+1 által birtokolt erőforrásra vár, …, TN a T1 által
        birtokoltra. Ez a holtpont negyedik feltétele (körkörös várakozás); a másik három (kölcsönös kizárás,
        foglalva várakozás, nincs erőszakos elvétel) ebben a modellben mindig teljesül. A detektálás nem
        nézi a jövőbeli kéréseket, csak a mostani állapotban keres kört.
      </p>
      <Notation />
      <Rule>
        A példában mindhárom taszk lefoglalja az első erőforrását (T1: R3, T2: R1, T3: R2), a 2. körben
        mindegyik a következő taszk erőforrására vár: T1 {'->'} T2 (R1), T2 {'->'} T3 (R2), T3 {'->'} T1 (R3), ez
        kör, tehát holtpont. Ha a taszkok nem egyszerre indulnának (pl. T1 lefut, mielőtt a többi indul),
        nem alakulna ki holtpont (Ea08, 22. dia).
      </Rule>
      <Sources>Ea08, 21. dia (példa és gráf), 23. dia (feltételek), 25. dia (detektálás körkereséssel)</Sources>
    </>
  ),
});

const topic = {
  id: 'holtpont',
  title: 'Holtpont',
  practiceView: 'deadlock',
  intro: (
    <div className="okt-topic-intro">
      <p>
        Holtpont: taszkok egy halmazában mindegyik olyan eseményre vár, amelyet csak a halmaz egy másik
        taszkja idézhet elő. A ZH-feladatok utasítássorokat adnak meg erőforrás-foglalásokkal és
        -felszabadításokkal, és a körönkénti lefutásról, a holtpontról és az utolsó erőforrásműveletről
        kérdeznek.
      </p>
      <p className="small muted">
        Egy lépés egy kör. A gráf és a táblázatok a kör végi állapotot mutatják. Forrás: Ea08 szinkronizáció
        (a dia sorszáma a PDF-oldalszámmal egyezik).
      </p>
    </div>
  ),
  subtopics: [stepsSub, ragSub],
};

export default topic;
