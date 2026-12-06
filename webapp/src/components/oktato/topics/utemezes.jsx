// Oktató témakör: ütemezés. Altémák: FCFS, SJF, SRTF, RR, prioritásos, többszintű (statikus /
// dinamikus), MFQ, két CPU. Minden altéma ugyanazt a bemeneti formátumot használja:
// soronként `azonosító érkezés löket [prioritás]`.
import { runScheduler } from '../../../engine/scheduling.js';
import { explainScheduling } from '../../../engine/explain/scheduling.js';
import { formatValue } from '../../../engine/answers.js';
import samplesData from '../../../data/samples.json';
import { sourceLabel } from '../../PracticeShared.jsx';
import { GanttRow } from '../../SchedulingPractice.jsx';

const SAMPLES = samplesData.scheduling;
const sampleOf = (id) => SAMPLES.find((s) => s.id === id);

// ---- Bemenet: szöveg <-> taszkok ----
// Az adatmező és a kiírás a ZH-jelölést követi, azonosítóval: `T1 [0,3]`, prioritással
// `T1 [prioritás,érkezés,löket]`.

const FIELD_NAMES = { priority: 'prioritás', arrival: 'érkezési idő', burst: 'löketidő' };
const fieldsOf = (withPriority) => (withPriority ? ['priority', 'arrival', 'burst'] : ['arrival', 'burst']);
const formatOf = (fields) => `azonosító [${fields.map((f) => FIELD_NAMES[f]).join(', ')}]`;
const zhLabel = (t, fields) => `${t.id} [${fields.map((f) => t[f] ?? 0).join(',')}]`;

function toText(data, fields) {
  return data.tasks.map((t) => zhLabel(t, fields)).join('\n');
}

function parseTasks(text, fields) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const format = formatOf(fields);
  if (!lines.length) return { error: `Adj meg legalább egy taszkot! Soronként: ${format}.` };
  if (lines.length > 8) return { error: 'Legfeljebb 8 taszkot kezel a kidolgozott példa.' };
  const tasks = [];
  const ids = new Set();
  for (const line of lines) {
    const parts = line.split(/[\s,;[\]]+/).filter(Boolean);
    if (parts.length !== fields.length + 1) return { error: `Hibás sor: „${line}”. Kell: ${format}.` };
    const [id, ...nums] = parts;
    const task = { id };
    fields.forEach((f, i) => {
      task[f] = Number(nums[i]);
    });
    if (!Number.isInteger(task.arrival) || task.arrival < 0) return { error: `Az érkezési idő nem nemnegatív egész: „${line}”.` };
    if (!Number.isInteger(task.burst) || task.burst < 1) return { error: `A löketidő legyen legalább 1: „${line}”.` };
    if (fields.includes('priority') && (!Number.isInteger(task.priority) || task.priority < 0)) {
      return { error: `A prioritás nem nemnegatív egész: „${line}”.` };
    }
    if (ids.has(id)) return { error: `Ez az azonosító kétszer szerepel: ${id}.` };
    ids.add(id);
    tasks.push(task);
  }
  return { tasks };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

function randomTasks({ withPriority, priorities, names }) {
  const n = randInt(3, 4);
  const tasks = [];
  for (let i = 0; i < n; i++) {
    const task = { id: names ? names[i] : `T${i + 1}`, arrival: randInt(0, 5), burst: randInt(1, 6) };
    if (withPriority) task.priority = pick(priorities);
    tasks.push(task);
  }
  tasks[0].arrival = 0;
  return tasks;
}

// ---- Közös megjelenítés ----
// A Gantt, a lépésszöveg és a sorok az azonosítót írják ki; a „Most fut” sor és a futási sorrend
// a ZH-jelölésű címkét (`zhLabels`), hogy a feladat szövegével összevethető legyen.

function Queues({ step }) {
  const { queues, levels } = step;
  if (!queues.length) return null;
  return (
    <>
      <ul className="okt-queues">
        {queues.map((q, lv) => (
          <li key={lv}>
            <span className="muted">{levels ? `${levels[lv]} sor:` : 'Futásra kész sor:'} </span>
            {q.length ? q.map((x) => `${x.id} (${x.remaining})`).join(', ') : '—'}
          </li>
        ))}
      </ul>
      {queues.some((q) => q.length) && <p className="small muted okt-queues-note">Zárójelben a hátralévő idő.</p>}
    </>
  );
}

function runningText(running, zhLabels) {
  const multi = running.length > 1;
  if (running.every((r) => !r)) return multi ? 'Minden CPU tétlen.' : 'A CPU tétlen.';
  return running
    .map((r, c) => {
      const prefix = multi ? `${c + 1}. CPU: ` : 'Most fut: ';
      return r ? `${prefix}${zhLabels[r.id] ?? r.id}, hátralévő ${r.remaining}` : `${prefix}tétlen`;
    })
    .join(' · ');
}

function StepView({ step }) {
  const { timeline, totalTime, ids, running, zhLabels } = step;
  return (
    <div className="okt-step-body">
      <div className="okt-gantt-box">
        {timeline.map((tl, c) => (
          <div key={c} className="gantt-cpu">
            {timeline.length > 1 && <div className="gantt-cpu-label">{c + 1}. CPU</div>}
            <GanttRow timeline={tl} totalTime={totalTime} ids={ids} labels={{}} />
          </div>
        ))}
      </div>
      <ul className="okt-lines">
        {step.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      <p className="okt-running">{runningText(running, zhLabels)}</p>
      <Queues step={step} />
    </div>
  );
}

function FinalView({ final }) {
  const { timelines, totalTime, ids, sequence, averages } = final;
  return (
    <div className="okt-final-body">
      <div className="okt-gantt-box">
        {timelines.map((tl, c) => (
          <div key={c} className="gantt-cpu">
            {timelines.length > 1 && <div className="gantt-cpu-label">{c + 1}. CPU</div>}
            <GanttRow timeline={tl} totalTime={totalTime} ids={ids} labels={{}} />
          </div>
        ))}
      </div>
      {sequence.map((s, c) => (
        <p key={c} className="okt-result-line">
          <strong>Futási sorrend{sequence.length > 1 ? ` (${c + 1}. CPU)` : ''}:</strong> {s.join(' ')}
        </p>
      ))}
      <p className="okt-result-line">
        <strong>Átlagos várakozási idő:</strong> {formatValue(averages.waiting)}
      </p>
      <ul className="okt-lines">
        {final.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

// ---- Altéma-gyár ----
// spec: { id, title, algorithm, Intro, example, sampleId?, exampleSource, exampleText?,
//         withPriority?, priorities?, names?, params?, configOf(data) }
function schedulingSubtopic(spec) {
  const withPriority = !!spec.withPriority;
  const fields = fieldsOf(withPriority);
  const configOf = spec.configOf ?? (() => ({}));
  return {
    id: spec.id,
    title: spec.title,
    Intro: spec.Intro,
    example: spec.example,
    sampleId: spec.sampleId,
    exampleSource: spec.exampleSource,
    exampleText: spec.exampleText,
    params: spec.params ?? [],
    dataLabel: `Adatok (soronként egy taszk: ${formatOf(fields)}):`,
    toText: (data) => toText(data, fields),
    parseText: (text, data) => {
      const r = parseTasks(text, fields);
      return r.error ? { error: r.error } : { data: { ...data, tasks: r.tasks } };
    },
    random: () => ({
      ...spec.example,
      tasks: randomTasks({ withPriority, priorities: spec.priorities ?? [0, 1, 2, 3], names: spec.names }),
    }),
    practice: (data) => ({
      tasks: data.tasks,
      algorithm: spec.algorithm,
      config: configOf(data),
    }),
    run: (data) => {
      const zhLabels = Object.fromEntries(data.tasks.map((t) => [t.id, zhLabel(t, fields)]));
      const tasks = data.tasks.map((t) => ({
        id: t.id,
        arrival: t.arrival,
        burst: t.burst,
        ...(t.priority === undefined ? {} : { priority: t.priority }),
      }));
      const cfg = configOf(data);
      const result = runScheduler(spec.algorithm, tasks, {
        quantum: cfg.quantum,
        cpus: cfg.cpus,
        config: cfg,
        trace: true,
      });
      const explained = explainScheduling(data.tasks, result);
      const timelines = result.timelines || [result.timeline];
      const totalTime = Math.max(...timelines.flat().map((s) => s.end), 1);
      const ids = data.tasks.map((t) => t.id);
      return {
        steps: explained.steps.map((s) => ({ ...s, ids, zhLabels, totalTime })),
        final: { ...explained.final, timelines, totalTime, ids, algorithm: result.algorithm },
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

// A ZH-jelölés és ugyanez az adatmezőben (azonosítóval), majd az altéma megjegyzése.
const Notation = ({ zh, example, children }) => (
  <p className="small okt-notation">
    <span className="muted">ZH-jelölés: </span>
    <code>{zh}</code>; az adatmezőben és a „Most fut” sorban azonosítóval együtt, pl.{' '}
    <code>{example}</code>.{children ? <> {children}</> : null}
  </p>
);

// ---- Altémák ----

const fcfsSub = schedulingSubtopic({
  id: 'fcfs',
  title: 'FCFS',
  algorithm: 'fcfs',
  example: {
    tasks: [
      { id: 'T1', arrival: 0, burst: 24 },
      { id: 'T2', arrival: 0, burst: 3 },
      { id: 'T3', arrival: 0, burst: 3 },
    ],
  },
  exampleSource: 'Ea05 1. rész, 13–14. dia tankönyvi példája (átlagos várakozási idő 17)',
  Intro: () => (
    <>
      <p>
        <strong>Legrégebben várakozó (FCFS).</strong> A futásra kész taszkok érkezési sorrendben,
        egy FIFO-sorban állnak; a soron következő addig fut, amíg a löketideje le nem telik. Nem
        preemptív: futó taszkot nem szakítunk meg, így egy hosszú löket mögött mindenki vár
        (konvojhatás).
      </p>
      <Notation zh="[érkezési idő, löketidő]" example="T1 [0,24]" />
      <Rule>
        Egyszerre érkező taszkoknál a feladat felsorolási sorrendje (azonosító szerint növekvő)
        dönt. A 24/3/3 löketű tankönyvi példa átlagos várakozási ideje 17 — ez az
        <code> check:solvers</code> referenciaértéke is.
      </Rule>
      <Sources>Ea05 1. rész, 13–14. dia (PDF 13–14. oldal)</Sources>
    </>
  ),
});

const sjfSample = sampleOf('2020-zh-5');
const sjfSub = schedulingSubtopic({
  id: 'sjf',
  title: 'SJF',
  algorithm: 'sjf',
  sampleId: sjfSample.id,
  example: { tasks: sjfSample.tasks.map((t) => ({ ...t })) },
  exampleSource: `${sourceLabel(sjfSample.source)} – ${sjfSample.title} (korábbi ZH-feladat)`,
  exampleText: sjfSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Legrövidebb löketidejű (SJF).</strong> A futásra kész taszkok a CPU-löketidejük
        szerint növekvő sorrendben állnak: mindig a legrövidebb löketű indul el. Nem preemptív, a
        megkezdett löket végig fut. Ez adja a legkisebb átlagos várakozási időt, de a hosszú
        löketűek kiéheztethetők.
      </p>
      <Notation zh="[érkezési idő, löketidő]" example="T1 [0,3]">
        Az ütemező csak a már megérkezett taszkok közül választ.
      </Notation>
      <Rule>
        A döntési kulcs az <strong>eredeti löketidő</strong>, nem a hátralévő (a 2023-as ZH-k
        Moodle-jelei ezt igazolják). Döntetlennél a korábban érkezett, majd a kisebb azonosítójú
        taszk nyer. A 24/3/3 löketű példán az átlagos várakozás 3 (FCFS-sel 17).
      </Rule>
      <Sources>Ea05 1. rész, 21. dia (PDF 21. oldal)</Sources>
    </>
  ),
});

const srtfSub = schedulingSubtopic({
  id: 'srtf',
  title: 'SRTF',
  algorithm: 'srtf',
  configOf: () => ({ cpus: 1 }),
  example: {
    tasks: [
      { id: 'T1', arrival: 0, burst: 7 },
      { id: 'T2', arrival: 2, burst: 4 },
      { id: 'T3', arrival: 4, burst: 1 },
      { id: 'T4', arrival: 5, burst: 4 },
    ],
  },
  exampleSource: 'saját példa az Ea05 1. rész 25–26. diájának mintájára',
  Intro: () => (
    <>
      <p>
        <strong>Legrövidebb hátralévő idejű (SRTF).</strong> Az SJF preemptív változata: amikor új
        taszk lép futásra kész állapotba, az ütemező összeveti a hátralévő idejét a futó taszk
        hátralévő idejével, és ha az új a rövidebb, megszakítja a futót. A példa időegységenként
        lépteti a döntéseket.
      </p>
      <Notation zh="[érkezési idő, löketidő]" example="T1 [0,7]">
        A lépések a hátralévő időket mutatják.
      </Notation>
      <Rule>
        Csak a <strong>szigorúan kisebb</strong> hátralévő idő szakít meg: egyenlőségnél a futó
        taszk folytatja. Döntetlennél a korábbi érkezés, majd az azonosító dönt. A megszakított
        taszk a sor végére kerül, és hátralévő idejével folytatja később.
      </Rule>
      <Sources>Ea05 1. rész, 25–26. dia (PDF 25–26. oldal)</Sources>
    </>
  ),
});

const rrSub = schedulingSubtopic({
  id: 'rr',
  title: 'Round Robin',
  algorithm: 'rr',
  params: [{ key: 'quantum', label: 'Időszelet (q)', min: 1, max: 9 }],
  configOf: (data) => ({ quantum: data.quantum ?? 2 }),
  example: {
    quantum: 2,
    tasks: [
      { id: 'T1', arrival: 0, burst: 5 },
      { id: 'T2', arrival: 1, burst: 3 },
      { id: 'T3', arrival: 2, burst: 1 },
      { id: 'T4', arrival: 3, burst: 2 },
    ],
  },
  exampleSource: 'saját példa az Ea05 1. rész 18–19. diájának mintájára (q = 2)',
  Intro: () => (
    <>
      <p>
        <strong>Körforgó (Round Robin).</strong> A futásra kész taszkok FIFO-sorban állnak, a sor
        eleje legfeljebb egy időszeletet (q) futhat. Ha letelik az időszelet, és a taszk még nem
        végzett, a sor végére kerül. Így a válaszidő rövid, de sok a kontextusváltás.
      </p>
      <Notation zh="[érkezési idő, löketidő]" example="T1 [0,5]">
        Az időszeletet (q) külön mező adja meg.
      </Notation>
      <Rule>
        Az időszelet alatt megérkező taszkok <strong>előbb</strong> kerülnek a sorba, mint az éppen
        kifutó (lejárt időszeletű) taszk. Ha a hátralévő idő kisebb a q-nál, a taszk csak addig fut,
        és befejeződik.
      </Rule>
      <Sources>Ea05 1. rész, 18–19. dia (PDF 18–19. oldal)</Sources>
    </>
  ),
});

const prioSub = schedulingSubtopic({
  id: 'prioritas',
  title: 'Prioritásos',
  algorithm: 'priority',
  withPriority: true,
  priorities: [1, 2, 3, 4],
  example: {
    tasks: [
      { id: 'T1', arrival: 0, burst: 4, priority: 3 },
      { id: 'T2', arrival: 1, burst: 3, priority: 1 },
      { id: 'T3', arrival: 2, burst: 1, priority: 4 },
      { id: 'T4', arrival: 3, burst: 2, priority: 2 },
    ],
  },
  exampleSource: 'saját példa az Ea05 1. rész 33–34. diájának mintájára',
  Intro: () => (
    <>
      <p>
        <strong>Prioritásos ütemező.</strong> A futásra kész taszkok a prioritásuk szerint
        (fontosság szerint csökkenő sorrendben) állnak; mindig a legfontosabb fut. Itt a nem
        preemptív változat szerepel: a megkezdett löket végig fut. A kis prioritású taszk
        kiéheztethető, ezellen öregítés (aging) véd.
      </p>
      <Notation zh="[prioritás, érkezési idő, löketidő]" example="T1 [3,0,4]" />
      <Rule>
        A ZH-feladatokban (és ebben a példában) a <strong>kisebb szám a fontosabb</strong>. Az
        előadás külön kiemeli: a „magasabb prioritás” nem azonos a „nagyobb számmal”, a számozás
        rendszerfüggő. Egyenlő prioritásnál az érkezés, majd az azonosító dönt.
      </Rule>
      <Sources>Ea05 1. rész, 33–34. dia (PDF 33–34. oldal)</Sources>
    </>
  ),
});

const mlSample = sampleOf('2025-zh-1');
const mlSub = schedulingSubtopic({
  id: 'tobbszintu',
  title: 'Többszintű (statikus/dinamikus)',
  algorithm: 'multilevel',
  withPriority: true,
  priorities: [0, 1],
  sampleId: mlSample.id,
  example: { tasks: mlSample.tasks.map((t) => ({ ...t })), config: mlSample.config },
  configOf: (data) => data.config ?? mlSample.config,
  exampleSource: `${sourceLabel(mlSample.source)} – ${mlSample.title} (korábbi ZH-feladat)`,
  exampleText: mlSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Statikus többszintű sorok.</strong> A taszkokat a prioritásuk alapján egyszer és
        mindenkorra egy szinthez (sorhoz) rendeljük, és minden szint saját algoritmust használ (itt
        a felső szint SJF, kooperatív; az alsó körforgó q = 2). A szintek globális ütemezője
        preemptív: a magasabb szinten várakozó taszk megszakítja az alacsonyabb szintűt.
      </p>
      <p>
        <strong>Dinamikus többszintű sorok.</strong> Ugyanígy működik, de a taszk mozoghat a szintek
        között: „fentebb” (upgrade) vagy „lentebb” (downgrade) lép. A ZH dinamikus feladata az MFQ,
        ezért a léptetett példa itt a statikus eset, a dinamikusat az <em>MFQ</em> altéma mutatja.
      </p>
      <Notation zh="[prioritás, érkezési idő, löketidő]" example="T2 [0,0,2]">
        A példában a prioritás 1 a felső (SJF), a 0 az alsó (RR q = 2) szint.
      </Notation>
      <Rule>
        A megszakított taszk a <strong>saját szintje sorának végére</strong> kerül, és újra futáskor
        teljes időszeletet kap (ezt a 2022-es ZH Moodle-jelei igazolják). Az SJF-szint kulcsa az
        eredeti löketidő. Minden egész időpontban előbb az akkor érkezők kerülnek a sorukba, csak
        utána a megszakított vagy lejárt időszeletű taszk.
      </Rule>
      <Sources>
        Ea05 2. rész, 43–45. dia (PDF 5–7. oldal), dinamikus sorok: 47. dia (PDF 9. oldal)
      </Sources>
    </>
  ),
});

const mfqSample = sampleOf('2025-pzh-8');
const mfqSub = schedulingSubtopic({
  id: 'mfq',
  title: 'MFQ (visszacsatolt sorok)',
  algorithm: 'mfq',
  names: ['A', 'B', 'C', 'D'],
  params: [
    { key: 'q1', label: '1. szint időszelete', min: 1, max: 9 },
    { key: 'q2', label: '2. szint időszelete', min: 1, max: 9 },
  ],
  sampleId: mfqSample.id,
  example: { tasks: mfqSample.tasks.map((t) => ({ ...t })), q1: 2, q2: 4 },
  configOf: (data) => ({ quantums: [data.q1 ?? 2, data.q2 ?? 4] }),
  exampleSource: `${sourceLabel(mfqSample.source)} – ${mfqSample.title} (korábbi ZH-feladat)`,
  exampleText: mfqSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Többszintű visszacsatolt sorok (MFQ).</strong> Minden taszk a legfelső szinten indul
        (RR[2]); aki kihasználja a teljes időszeletét, egy szinttel lejjebb lép (RR[4]), majd a
        legalsó, FCFS szintre. Így a rövid (I/O-intenzív) taszkok fent maradnak, a CPU-intenzívek
        lejjebb kerülnek — az ütemező a múltból tanul.
      </p>
      <Notation zh="név[érkezési idő, löketidő]" example="A [0,6]">
        Az n. ütem a [n−1, n) időegység.
      </Notation>
      <Rule>
        Lejjebb lépni csak a <strong>teljes időszelet</strong> kihasználásával lehet. A megszakított
        taszk a szintjén marad, és újra futáskor teljes időszeletet kap. A felsőbb szinten várakozó
        taszk megszakítja az alsóbb szintűt.
      </Rule>
      <Sources>Ea05 2. rész, 49–50. dia (PDF 11–12. oldal)</Sources>
    </>
  ),
});

const multiSample = sampleOf('2024-zh-13');
const multiSub = schedulingSubtopic({
  id: 'ket-cpu',
  title: 'Két CPU (SRTF, globális sor)',
  algorithm: 'srtf',
  names: ['A', 'B', 'C', 'D'],
  sampleId: multiSample.id,
  example: { tasks: multiSample.tasks.map((t) => ({ ...t })), cpus: 2 },
  configOf: (data) => ({ cpus: data.cpus ?? 2 }),
  exampleSource: `${sourceLabel(multiSample.source)} – ${multiSample.title} (korábbi ZH-feladat)`,
  exampleText: multiSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Többprocesszoros ütemezés globális sorral.</strong> Két CPU, egy közös futásra kész
        sor, SRTF döntési szabály. A terheléselosztás szimmetrikus: a taszkok bármelyik CPU-n
        futhatnak, de a 2. CPU csak akkor kap terhelést, ha az 1. már foglalt.
      </p>
      <Notation zh="név[érkezési idő, löketidő]" example="A [0,4]">
        A Gantt CPU-nként külön sorban látszik.
      </Notation>
      <Rule>
        Futó taszk <strong>nem vált processzort</strong>. Az érkező taszk a leghosszabb hátralévő
        idejű futót szakítja meg, és csak akkor, ha a sajátja szigorúan kisebb. A megszakított a
        közös sorba kerül vissza. (A 2024-es ZH és I. turnus Moodle-jelei ezt igazolják.)
      </Rule>
      <Sources>Ea05 3. rész, 106–108. dia (PDF 23–25. oldal)</Sources>
    </>
  ),
});

const topic = {
  id: 'utemezes',
  title: 'Ütemezés',
  practiceView: 'scheduling',
  intro: (
    <div className="okt-topic-intro">
      <p>
        Az ütemező dönti el, melyik futásra kész taszk kapja meg a CPU-t. A ZH-feladatokban a
        taszkokat az érkezési idejük és a CPU-löketidejük (plusz néha a prioritásuk) adja meg, és a
        lefutási sorrendet, a Gantt-diagramot vagy az időjellemzőket kell meghatározni.
      </p>
      <ul className="okt-lines">
        <li>
          <strong>Körülfordulási idő</strong> = befejezési idő − érkezési idő (mennyi ideig volt a
          taszk a rendszerben).
        </li>
        <li>
          <strong>Várakozási idő</strong> = körülfordulási idő − löketidő (mennyit várt futásra
          készen).
        </li>
        <li>
          <strong>Válaszidő</strong> = az első futás kezdete − érkezési idő (mennyit várt az első
          CPU-ra kerülésig).
        </li>
      </ul>
      <p className="small muted">
        Egy lépés egy döntési időpont: ekkor érkezik, fejeződik be, szakad meg vagy indul el egy
        taszk. A nem preemptív és az RR ütemezőknél a két döntés között érkező taszkokat a
        következő lépés sorolja fel, a saját érkezési idejükkel. A részleges Gantt azt mutatja, ami
        a döntés pillanatáig megtörtént.
      </p>
    </div>
  ),
  subtopics: [fcfsSub, sjfSub, srtfSub, rrSub, prioSub, mlSub, mfqSub, multiSub],
};

export default topic;
