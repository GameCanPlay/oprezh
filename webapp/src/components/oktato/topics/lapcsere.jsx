// Oktató témakör: lapcsere. Altémák: FIFO, LRU, OPT, óra, LRU egy használt-bittel, tárba
// fagyasztás, Bélády-anomália. Bemenet: a hivatkozási sorozat egy sorban (szóközzel), a keretek
// száma (és fagyasztásnál a fagyasztás hossza) számmezőben.
import { PAGERS, fifo, frameLetter } from '../../../engine/paging.js';
import { explainPaging } from '../../../engine/explain/paging.js';
import samplesData from '../../../data/samples.json';
import { sourceLabel } from '../../PracticeShared.jsx';

const SAMPLES = samplesData.paging;
const sampleOf = (id) => SAMPLES.find((s) => s.id === id);

const REFERENCE = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];
const BELADY = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];

// ---- Bemenet: szöveg <-> hivatkozások ----

function parseRefs(text) {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return { error: 'Adj meg legalább egy hivatkozást (lapszámok szóközzel elválasztva)!' };
  if (parts.length > 30) return { error: 'Legfeljebb 30 hivatkozást kezel a kidolgozott példa.' };
  const refs = [];
  for (const x of parts) {
    const n = Number(x);
    if (!Number.isInteger(n) || n < 0 || n > 99) return { error: `Hibás lapszám: „${x}”. A lapszám 0 és 99 közötti egész.` };
    refs.push(n);
  }
  return { refs };
}

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const randomRefs = (len, minPage, maxPage) => Array.from({ length: len }, () => randInt(minPage, maxPage));

const FRAMES_PARAM = { key: 'frames', label: 'Keretek száma', min: 1, max: 6 };

// ---- Közös megjelenítés ----

// A keret-tábla az 1..k. hivatkozásig; a mostani oszlop kiemelve. Óránál a cellában a használt bit
// is látszik, és a mutató helyét a sor címkéje jelzi.
function FrameTable({ cols, refs, frames, current }) {
  const clock = cols.some((c) => c.bits);
  const hand = clock ? cols[cols.length - 1].hand : null;
  return (
    <div className="paging-scroll okt-table-box">
      <table className="paging-table okt-paging-table">
        <thead>
          <tr>
            <th>Hiv.</th>
            {cols.map((c, i) => (
              <th
                key={i}
                className={`${c.blocked ? 'blocked-col' : c.fault ? 'fault-col' : 'hit-col'} ${i === current ? 'okt-current' : ''}`}
              >
                {refs[i]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: frames }).map((_, row) => (
            <tr key={row}>
              <td className={`frame-label ${hand === row ? 'okt-hand' : ''}`}>
                {frameLetter(row)}
                {hand === row && <span className="okt-hand-mark"> mutató</span>}
              </td>
              {cols.map((c, i) => {
                const val = c.frames[row];
                return (
                  <td
                    key={i}
                    className={`${c.frameIndex === row && c.fault && !c.blocked ? 'cell-new' : ''} ${c.frozen[row] ? 'cell-frozen' : ''} ${i === current ? 'okt-current' : ''}`}
                  >
                    {val === null || val === undefined ? '' : val}
                    {c.bits && val !== null && val !== undefined && <sup className="okt-bit">{c.bits[row]}</sup>}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="code-row">
            <td className="frame-label">Betöltés</td>
            {cols.map((c, i) => (
              <td key={i} className={i === current ? 'okt-current' : ''}>
                {c.code}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// A teljes hivatkozási sorozat a haladással: zöld a már feldolgozott, kiemelt a mostani, halvány a
// még hátralévő hivatkozás.
function RefProgress({ refs, current }) {
  return (
    <div className="okt-refs">
      <span className="small muted">
        Hivatkozás {current + 1} / {refs.length}:
      </span>
      <ol className="okt-refs-list" aria-label="Hivatkozási sorozat">
        {refs.map((r, i) => (
          <li
            key={i}
            className={i < current ? 'okt-ref-done' : i === current ? 'okt-ref-now' : 'okt-ref-todo'}
            aria-current={i === current ? 'step' : undefined}
          >
            {r}
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepView({ step }) {
  const anyFrozen = step.cols.some((c) => c.frozen.some(Boolean));
  const clock = !!step.bits;
  return (
    <div className="okt-step-body">
      <RefProgress refs={step.refs} current={step.i} />
      <FrameTable cols={step.cols} refs={step.refs} frames={step.frameCount} current={step.i} />
      <p className="small muted okt-legend">
        Felül a teljes sorozat: zöld a már feldolgozott, kék a mostani, halvány a még hátralévő
        hivatkozás. A táblában oszloponként egy hivatkozás, a kiemelt oszlop a mostani. Piros fejléc: laphiba, zöld: találat
        {step.cols.some((c) => c.blocked) ? ', narancs: kiszolgálatlan (*)' : ''}; a kiemelt cella az éppen
        behozott lap
        {anyFrozen ? ', a szaggatott keretes cella a lépés után fagyasztott keret' : ''}
        {clock ? '; a kis szám a használt bit, a „mutató” felirat az óramutató helye a lépés után' : ''}.
      </p>
      <ul className="okt-lines">
        {step.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

function FinalView({ final }) {
  return (
    <div className="okt-final-body">
      <p className="okt-result-line">
        <strong>Betöltés:</strong> {final.codes.join(' ')}
      </p>
      <p className="okt-result-line">
        <strong>Laphibák:</strong> {final.faults}
      </p>
      {final.lines.length > 0 && (
        <ul className="okt-lines">
          {final.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// A záró sorok (a FinalView `.okt-lines` listája): találatok, kiszolgálatlan kérések, és a
// Bélády-altémánál a keretszám növelésének hatása.
function finalLines(result, refs, frames, belady) {
  const lines = [`Találatok: ${result.hits}, laphiba-arány: ${Math.round((result.faults / refs.length) * 100)}%.`];
  if (result.unserved > 0) {
    lines.push(`Kiszolgálatlan kérés (*): ${result.unserved}; ez is laphibának számít, de a lap nem kerül be.`);
  }
  if (belady) {
    const more = fifo(refs, frames + 1).faults;
    lines.push(
      more > result.faults
        ? `Bélády-anomália: ${frames + 1} kerettel ${more} laphiba lenne, több, mint ${frames} kerettel (${result.faults}).`
        : `${frames + 1} kerettel ${more} laphiba lenne, ez nem több, mint ${frames} kerettel (${result.faults}): itt nincs anomália.`,
    );
  }
  return lines;
}

// ---- Altéma-gyár ----
// spec: { id, title, algorithm, options(data), Intro, example, sampleId?, exampleSource, exampleText?,
//         params?, random?, belady? }
function pagingSubtopic(spec) {
  const optionsOf = spec.options ?? (() => ({}));
  return {
    id: spec.id,
    title: spec.title,
    Intro: spec.Intro,
    example: spec.example,
    sampleId: spec.sampleId,
    exampleSource: spec.exampleSource,
    exampleText: spec.exampleText,
    dataLabel: 'Hivatkozási sorozat (lapszámok szóközzel):',
    params: spec.params ?? [FRAMES_PARAM],
    toText: (data) => data.refs.join(' '),
    parseText: (text, data) => {
      const r = parseRefs(text);
      if (r.error) return { error: r.error };
      const { note, ...rest } = data;
      return { data: { ...rest, refs: r.refs } };
    },
    random: spec.random ?? (() => ({ ...spec.example, refs: randomRefs(randInt(10, 14), 0, 5) })),
    practice: (data) => ({ refs: data.refs, frames: data.frames, algorithm: spec.algorithm, options: optionsOf(data) }),
    run: (data) => {
      const result = PAGERS[spec.algorithm].fn(data.refs, data.frames, { ...optionsOf(data), trace: true });
      const explained = explainPaging(data.refs, data.frames, result);
      const steps = explained.steps.map((s, i) => ({
        ...s,
        cols: explained.steps.slice(0, i + 1),
        refs: data.refs,
        frameCount: data.frames,
      }));
      return {
        steps,
        final: { ...explained.final, lines: finalLines(result, data.refs, data.frames, spec.belady) },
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

const Notation = ({ children }) => (
  <p className="small okt-notation">
    <span className="muted">ZH-jelölés: </span>
    {children}
  </p>
);

const CodeNotation = () => (
  <Notation>
    a kereteket betűk (A, B, C), a lapokat számok jelölik. A „Betöltés:” sorban hivatkozásonként{' '}
    <code>-</code> = nem volt laphiba, <code>A</code> = ebbe a keretbe töltöttük a lapot (néhol keret +
    lap: <code>A1</code>), <code>*</code> = a kérés nem szolgálható ki.
  </Notation>
);

// ---- Altémák ----

const referenceExample = { refs: REFERENCE, frames: 3 };
const referenceSource = (n) =>
  `a tankönyvi referenciasor 3 kerettel (${n} laphiba; a projekt check:solvers referenciaértéke)`;

const fifoSub = pagingSubtopic({
  id: 'fifo',
  title: 'FIFO',
  algorithm: 'fifo',
  example: referenceExample,
  exampleSource: referenceSource(15),
  Intro: () => (
    <>
      <p>
        <strong>FIFO.</strong> Laphibánál, ha nincs szabad keret, a <strong>legrégebben behozott</strong>{' '}
        lapot dobjuk ki. A betöltési sorrendet egy sor tartja nyilván; a találat ezen nem változtat
        (a FIFO nem figyeli a használatot).
      </p>
      <CodeNotation />
      <Rule>
        Üres keretből mindig az első szabadot (A, B, C sorrendben) töltjük. Több keret nem mindig
        jelent kevesebb laphibát: lásd a <em>Bélády-anomália</em> altémát.
      </Rule>
      <Sources>Ea06, 31. dia (áttekintés), 33–35. dia (FIFO, feladatmegoldás 3 és 4 kerettel), 36. dia (értékelés)</Sources>
    </>
  ),
});

const lruSub = pagingSubtopic({
  id: 'lru',
  title: 'LRU',
  algorithm: 'lru',
  example: referenceExample,
  exampleSource: referenceSource(12),
  Intro: () => (
    <>
      <p>
        <strong>Legrégebben nem használt (LRU).</strong> Laphibánál azt a lapot dobjuk ki, amelyikre a{' '}
        <strong>legrégebben hivatkoztunk</strong>. Minden hivatkozás (a találat is) frissíti a lap utolsó
        használatát; a lépések ezt a sorszámot mutatják.
      </p>
      <CodeNotation />
      <Rule>
        A múltbeli használat jó becslője a jövőnek, ezért az LRU áll legközelebb az optimálishoz, de
        hardvertámogatás nélkül drága. A frissen behozott lapot könnyen lecseréli — ezért van a tárba
        fagyasztás.
      </Rule>
      <Sources>Ea06, 42. dia (LRU), 43. dia (értékelés)</Sources>
    </>
  ),
});

const optSub = pagingSubtopic({
  id: 'opt',
  title: 'OPT',
  algorithm: 'opt',
  example: referenceExample,
  exampleSource: referenceSource(9),
  Intro: () => (
    <>
      <p>
        <strong>Optimális (OPT, Bélády).</strong> Azt a lapot dobjuk ki, amelyikre a{' '}
        <strong>legkésőbb lesz szükség</strong> (vagy soha többé). Ehhez a jövőbeli hivatkozásokat is ismerni
        kell, ezért a valóságban nem valósítható meg; a többi algoritmus mércéje.
      </p>
      <CodeNotation />
      <Rule>
        Ha több bent lévő lapra sem hivatkozunk többé, közülük az első keretben lévőt dobjuk. Ugyanazon a
        soron az OPT laphibaszáma alsó korlát: itt 9, az LRU-é 12, a FIFO-é 15.
      </Rule>
      <Sources>Ea06, 31. dia („ideális megoldás: amelyik lapra legkésőbb lesz szükség”), 36. dia</Sources>
    </>
  ),
});

const clockSample = sampleOf('2020-zh-13');
const clockSub = pagingSubtopic({
  id: 'ora',
  title: 'Óra (clock)',
  algorithm: 'clock',
  options: () => ({ loadSetsRefBit: false }),
  sampleId: clockSample.id,
  example: { refs: [...clockSample.refs], frames: clockSample.frames },
  exampleSource: `${sourceLabel(clockSample.source)} – ${clockSample.title} (korábbi ZH-feladat)`,
  exampleText: clockSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Óra (clock) és újabb esély (SC).</strong> A keretek körkörös listában állnak, egy mutató
        jár körbe. Laphibánál a mutató a használt bitet nézi: ha 1, nullázza (a lap „újabb esélyt”
        kap) és továbblép; ha 0, az a lap az áldozat. Betöltés után a mutató a következő keretre áll;
        találatkor csak a bit lesz 1, a mutató nem mozdul.
      </p>
      <CodeNotation />
      <Rule>
        <p>
          <strong>ZH-szabály:</strong> betöltéskor a használt bit <strong>0</strong>, csak a későbbi
          találat állítja 1-re (a 2020-as ZH és a 2023-as ZH 1. csoport Moodle-jelei csak így jönnek ki).
          A fagyasztott keretet a mutató érintetlenül átugorja.
        </p>
        <p>
          <strong>Tankönyvi eltérés:</strong> az előadás szerint a használt bitet az MMU állítja be minden
          hivatkozáskor, így a betöltő hivatkozás után a bit <strong>1</strong>. A gyakorlóban a „Betöltéskor a
          használt bit 0” kapcsolóval mindkettő kipróbálható.
        </p>
      </Rule>
      <Sources>Ea06, 37. dia (újabb esély, a használt bitet az MMU állítja), 39–40. dia (óra lapcsere és értékelése)</Sources>
    </>
  ),
});

const lruBitSample = sampleOf('2025-zh-13');
const lruBitSub = pagingSubtopic({
  id: 'lru-bit',
  title: 'LRU egy használt-bittel',
  algorithm: 'lru',
  sampleId: lruBitSample.id,
  example: { refs: [...lruBitSample.refs], frames: lruBitSample.frames },
  exampleSource: `${sourceLabel(lruBitSample.source)} – ${lruBitSample.title} (korábbi ZH-feladat)`,
  exampleText: lruBitSample.text,
  Intro: () => (
    <>
      <p>
        <strong>„Egybites” LRU, egyenlőségnél FIFO.</strong> A ZH-k szövege szerint az LRU csak egyetlen
        biten tárolja a használatot, és egyforma érték esetén FIFO szerint dönt. A gyakorlatban ez{' '}
        <strong>a sima LRU-val számolandó</strong>: mindig a legrégebben használt lap az áldozat.
      </p>
      <CodeNotation />
      <Rule>
        A korábbi ZH-k ellenőrzése szerint négy ilyen feladat (2022 ZH, 2023 pót ZH, 2024 pót ZH, 2025 ZH)
        minden Moodle-jele a sima LRU kimenetével egyezik, a kipróbált egybites változatokkal viszont nem.
        Ezért itt is a sima LRU fut. A 2025-ös feladat keret + lap alakban kéri a választ (pl.{' '}
        <code>B4</code>); a kód betűje ugyanaz, mint a „Betöltés:” sorban.
      </Rule>
      <Sources>Ea06, 42–43. dia (LRU)</Sources>
    </>
  ),
});

const lockSample = sampleOf('2023-pzh-14');
const lockQuestion = lockSample.questions.find((q) => q.id === 'actions-lock');
const lockSub = pagingSubtopic({
  id: 'fagyasztas',
  title: 'Tárba fagyasztás',
  algorithm: 'lru',
  options: (data) => ({ lockSteps: data.lockSteps }),
  params: [FRAMES_PARAM, { key: 'lockSteps', label: 'Fagyasztás (lapkérés)', min: 0, max: 9 }],
  sampleId: lockSample.id,
  example: { refs: [...lockSample.refs], frames: lockSample.frames, lockSteps: lockQuestion.options.lockSteps },
  exampleSource: `${sourceLabel(lockSample.source)} – ${lockSample.title}, a második (fagyasztásos) rész (korábbi ZH-feladat)`,
  exampleText: lockSample.text,
  Intro: () => (
    <>
      <p>
        <strong>Tárba fagyasztás (page locking).</strong> A frissen behozott lapnak még nincs múltja, ezért a
        lapcsere könnyen kidobná. A fagyasztott (zárolt) lap nem lehet áldozat; az első rá eső hivatkozás
        feloldja a zárolást. A példa LRU-val fut.
      </p>
      <CodeNotation />
      <Rule>
        <p>
          <strong>ZH-szabály:</strong> az i. hivatkozáskor behozott lap legfeljebb a következő N
          lapkérésig fagyasztott (a behozás lépése nem számít), de az első rá eső találat feloldja. Ha
          minden keret fagyasztott, a kérés <code>*</code>: kiszolgálatlan marad (laphibának számít), a
          memória és az óramutató nem változik, és a kérést nem kell megismételni. (A 2023-as ZH 1. csoport
          Moodle-jelei igazolják: a fix N lépéses értelmezés más eredményt adna.)
        </p>
        <p>
          <strong>Tankönyvi eltérés:</strong> az előadásban a fagyasztás az I/O művelet végéig vagy az első
          hivatkozásig tart, lépésszám nélkül; az N lapkérés a ZH-feladatok egyszerűsítése.
        </p>
      </Rule>
      <Sources>Ea06, 44. dia (a lapok tárba fagyasztása)</Sources>
    </>
  ),
});

const BELADY_TABLE = [1, 2, 3, 4, 5, 6].map((k) => ({ frames: k, faults: fifo(BELADY, k).faults }));

// Legfeljebb 500 véletlen, 12 hosszú sorozat (lapok 1–5) közül az első, amelyen FIFO-val 4 kerettel
// több a laphiba, mint 3 kerettel.
function randomBelady() {
  for (let t = 0; t < 500; t++) {
    const refs = randomRefs(12, 1, 5);
    const f3 = fifo(refs, 3).faults;
    const f4 = fifo(refs, 4).faults;
    if (f4 > f3) {
      return { refs, frames: 3, note: `Véletlen anomáliás sorozat (${t + 1}. próbálkozás): FIFO 3 kerettel ${f3}, 4 kerettel ${f4} laphiba.` };
    }
  }
  return {
    refs: [...BELADY],
    frames: 3,
    note: 'Nem találtam anomáliás sorozatot 500 véletlen próbálkozásból, ezért az alappélda maradt.',
  };
}

const beladySub = pagingSubtopic({
  id: 'belady',
  title: 'Bélády-anomália',
  algorithm: 'fifo',
  belady: true,
  example: { refs: [...BELADY], frames: 3 },
  exampleSource: 'a klasszikus Bélády-sorozat FIFO-val (3 kerettel 9, 4 kerettel 10 laphiba)',
  random: randomBelady,
  Intro: () => (
    <>
      <p>
        <strong>Bélády-anomália.</strong> Azt várnánk, hogy több kerettel kevesebb a laphiba. FIFO-nál ez
        nem mindig igaz: van olyan sorozat, amelyen a keretszám növelésével a laphibák száma{' '}
        <strong>nő</strong>. Az LRU és az OPT ettől mentes (a kevesebb keret tartalma mindig része a
        többének).
      </p>
      <div className="okt-table-box">
        <table className="paging-table okt-belady-table">
          <thead>
            <tr>
              <th>Keretek</th>
              {BELADY_TABLE.map((r) => (
                <th key={r.frames}>{r.frames}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="frame-label">FIFO-laphibák</td>
              {BELADY_TABLE.map((r) => (
                <td key={r.frames} className={r.frames === 4 ? 'okt-current' : ''}>
                  {r.faults}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="small muted">
        A sorozat: <code>{BELADY.join(' ')}</code>. A keretszám mezőben 3 és 4 között váltva a léptető
        mindkét lefutást megmutatja; a „Véletlen példa” új anomáliás sorozatot keres.
      </p>
      <Rule title="Mire figyelj a ZH-n?">
        A keretszám növelése FIFO-nál nem garantál kevesebb laphibát; ha egy feladat ezt kérdezi, mindkét
        keretszámmal végig kell számolni.
      </Rule>
      <Sources>Ea06, 34–35. dia (FIFO 3 és 4 kerettel), 36. dia (Bélády-féle anomália)</Sources>
    </>
  ),
});

const topic = {
  id: 'lapcsere',
  title: 'Lapcsere',
  practiceView: 'paging',
  intro: (
    <div className="okt-topic-intro">
      <p>
        Laphiba akkor van, ha a hivatkozott lap nincs a memóriában. Ha van szabad keret, oda töltjük be;
        ha nincs, a lapcsere-algoritmus választ egy áldozatot, és a helyére kerül az új lap. A
        ZH-feladatok egy hivatkozási sorozatot és a keretek számát adják meg, és hivatkozásonként azt
        kérdezik, melyik keretbe kerül a lap, vagy hány laphiba történik.
      </p>
      <p className="small muted">
        Egy lépés egy hivatkozás. A keret-tábla a lépés utáni állapotot mutatja az adott oszlopig.
        Forrás: Ea06 memóriakezelés (a dia sorszáma a PDF-oldalszámmal egyezik).
      </p>
    </div>
  ),
  subtopics: [fifoSub, lruSub, optSub, clockSub, lruBitSub, lockSub, beladySub],
};

export default topic;
