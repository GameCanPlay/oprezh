import { useEffect, useState } from 'react';
import questions from '../data/questions.json';

const CARDS = [
  {
    key: 'truefalse',
    title: 'Igaz-hamis teszt',
    desc: 'A ZH 1. része: 15 állítás, 10 perc, +1 / −0.5 / 0 pontozás. Témakör szerint is gyakorolható.',
    tag: '1. rész',
  },
  {
    key: 'flashcards',
    title: 'Kártyák',
    desc: 'Igaz-hamis kérdések 10–15 kártyás szakaszokban, témakörönként vagy egyben. Megjegyzi, mit találtál el, a kevésbé ismert kártyák gyakrabban jönnek.',
    tag: '1. rész',
  },
  {
    key: 'questions',
    title: 'Kérdésbank',
    desc: 'Az összes igaz-hamis kérdés egy listában, a válasszal. Kereshető, szűrhető, a válaszok elrejthetők.',
    tag: '1. rész',
  },
  {
    key: 'feladatsor',
    title: 'Feladatsor-gyakorló',
    desc: 'A ZH 2. részének nem számolós kérdései: kitöltős, legördülős, behúzós, feleletválasztós, sorrend, kódösszeállítás. Részpontozás, nincs negatív pont.',
    tag: '2. rész',
  },
  {
    key: 'zh',
    title: 'ZH-szimuláció',
    desc: 'Véletlen 2. rész a korábbi feladatsorok összetételével: valódi ZH-feladatok és kapcsolható generált számolós feladatok, 30 perc, részpontozás. Teljes ZH is: előtte az 1. rész a 8 pontos kapuval.',
    tag: '2. rész',
  },
  {
    key: 'scheduling',
    title: 'Ütemezés',
    desc: 'FCFS, SJF, SRTF, Round-Robin, prioritásos, többszintű, MFQ, 2 CPU. Gantt-diagram, időjellemzők; „oldd meg magad” mód és korábbi ZH-feladatok.',
    tag: 'számítás',
  },
  {
    key: 'paging',
    title: 'Lapcsere',
    desc: 'FIFO, LRU, OPT és Óra (Second Chance), tárba fagyasztással. Lépésenkénti tábla, laphibaszám; „oldd meg magad” mód és korábbi ZH-feladatok.',
    tag: 'számítás',
  },
  {
    key: 'laptabla',
    title: 'Laptábla',
    desc: 'Laptábla, diszk blokk leíró és kerettábla: hol van a lap, mit tesz a memóriakezelő, kié a keret, mi a fizikai cím. Generált feladatok és a korábbi ZH-k ábrái, „oldd meg magad” móddal.',
    tag: 'számítás',
  },
  {
    key: 'deadlock',
    title: 'Holtpont',
    desc: 'Erőforrás-allokációs gráf lépésenkénti szimulációja, körkörös várakozás detektálása; „oldd meg magad” mód és korábbi ZH-feladatok.',
    tag: 'számítás',
  },
  {
    key: 'oktato',
    title: 'Oktató: hogyan számoljuk?',
    desc: 'Lépésenkénti magyarázat a számolós feladatokhoz: minden döntésnél megmondja, melyik szabály szerint melyik taszk kerül sorra. Saját és véletlen példával is.',
    tag: 'tanulás',
  },
  {
    key: 'materials',
    title: 'Tananyagok',
    desc: 'Az előadásdiák és az összefoglaló jegyzet az oldalon belül, kereséssel.',
    tag: 'olvasás',
  },
];

export default function Home({ goTo }) {
  // A feladatsor-bank a gyakorlóval közös, lusta darabban van; a darabszámhoz csak utólag töltjük be.
  const [feladatsorCount, setFeladatsorCount] = useState(null);
  useEffect(() => {
    let alive = true;
    import('../data/feladatsor.json').then((m) => alive && setFeladatsorCount(m.default.length));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="home">
      <section className="hero">
        <h1>Készülj az Operációs rendszerek ZH-ra</h1>
        <p>
          Interaktív gyakorló a VIMIAB03 tárgyhoz: igaz-hamis tesztkérdések, a feladatsor nem
          számolós kérdései (kitöltős, legördülős, behúzós és társaik) és a tipikus számítási
          feladatok (ütemezés, lapcsere, holtpont) lépésenkénti megoldással.
        </p>
        <p className="muted">
          Jelenleg {questions.length} igaz-hamis
          {feladatsorCount !== null && <> és {feladatsorCount} feladatsor-kérdés</>} a bankban.
        </p>
      </section>
      <section className="card-grid">
        {CARDS.map((c) => (
          <button key={c.key} className="card" onClick={() => goTo(c.key)}>
            <span className="card-tag">{c.tag}</span>
            <h3>{c.title}</h3>
            <p>{c.desc}</p>
          </button>
        ))}
      </section>
      <section className="info-box">
        <h2>A ZH felépítése</h2>
        <ul>
          <li>
            <strong>1. rész (igaz-hamis):</strong> 15 kérdés, 10 perc. Helyes +1, hibás −0.5, üres 0 pont.
            Megfeleléshez az 1. rész min. 60%-a kell.
          </li>
          <li>
            <strong>2. rész (feladatsor):</strong> számítási és gyakorlati feladatok, 30 perc, nincs
            negatív pontozás. A teljes ZH-ból min. 40% kell.
          </li>
          <li>Segédeszköz (számológép sem) egyik részhez sem használható.</li>
        </ul>
      </section>
    </div>
  );
}
