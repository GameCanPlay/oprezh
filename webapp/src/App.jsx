import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import TrueFalseQuiz from './components/TrueFalseQuiz.jsx';
import Flashcards from './components/Flashcards.jsx';
import QuestionBrowser from './components/QuestionBrowser.jsx';
import SchedulingPractice from './components/SchedulingPractice.jsx';
import PagingPractice from './components/PagingPractice.jsx';
import LaptablaPractice from './components/LaptablaPractice.jsx';
import DeadlockPractice from './components/DeadlockPractice.jsx';
import Home from './components/Home.jsx';
import { getInitialTheme, applyTheme } from './theme.js';

// A PDF.js nagy, ezért a nézegető csak megnyitáskor töltődik le.
const Materials = lazy(() => import('./components/Materials.jsx'));
// A feladatsor-kérdésbank is csak megnyitáskor töltődik le, hogy a kezdőlap gyors maradjon.
const FeladatsorPractice = lazy(() => import('./components/FeladatsorPractice.jsx'));
// Az oktatófelület (témakörök, magyarázó formázók) is lustán töltődik be.
const OktatoView = lazy(() => import('./components/oktato/OktatoView.jsx'));
// A ZH-szimuláció (2. rész-összeállító, generátorok, a feladatsorok forrásadatai) is lusta darab.
const ZhSimulation = lazy(() => import('./components/ZhSimulation.jsx'));

const VIEWS = {
  home: { label: 'Kezdőlap', component: Home },
  truefalse: { label: 'Igaz-hamis teszt', component: TrueFalseQuiz },
  flashcards: { label: 'Kártyák', component: Flashcards },
  questions: { label: 'Kérdésbank', component: QuestionBrowser },
  feladatsor: { label: 'Feladatsor', component: FeladatsorPractice },
  zh: { label: 'ZH-szimuláció', component: ZhSimulation },
  scheduling: { label: 'Ütemezés', component: SchedulingPractice },
  paging: { label: 'Lapcsere', component: PagingPractice },
  laptabla: { label: 'Laptábla', component: LaptablaPractice },
  deadlock: { label: 'Holtpont', component: DeadlockPractice },
  oktato: { label: 'Oktató', component: OktatoView },
  materials: { label: 'Tananyagok', component: Materials, wide: true },
};

export default function App() {
  const [view, setView] = useState('home');
  // Nézetváltáskor átadható paraméterek (pl. az oktatóból a gyakorlóba: minta vagy előtöltött adat).
  // A navId a paraméteres váltásnál újramountolja a nézetet, hogy az előtöltés lefusson.
  const [params, setParams] = useState(null);
  const [navId, setNavId] = useState(0);
  const [theme, setTheme] = useState(getInitialTheme);
  const Current = VIEWS[view].component;

  const goTo = (key, next = null) => {
    setView(key);
    setParams(next);
    if (next) setNavId((n) => n + 1);
  };

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // A ragadós fejléc tényleges magassága CSS-változóba, hogy a ragadós sávok (pl. a teszt
  // „Beadás” sávja) alatta tapadjanak. Mobilon a fejléc két sorba törik, ezért mérni kell.
  const topbarRef = useRef(null);
  useEffect(() => {
    const el = topbarRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  return (
    <div className="app">
      <header className="topbar" ref={topbarRef}>
        <button className="brand" onClick={() => goTo('home')}>
          <span className="brand-mark">OS</span>
          <span>OpRendszerek ZH gyakorló</span>
        </button>
        <nav className="nav">
          {Object.entries(VIEWS).map(([key, v]) => (
            <button
              key={key}
              className={`nav-btn ${view === key ? 'active' : ''}`}
              onClick={() => goTo(key)}
            >
              {v.label}
            </button>
          ))}
        </nav>
        <button
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Váltás világos módra' : 'Váltás sötét módra'}
          aria-label="Téma váltása"
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </header>
      <main className={`content ${VIEWS[view].wide ? 'wide' : ''}`}>
        <Suspense fallback={<div className="panel muted">Betöltés…</div>}>
          <Current key={navId} goTo={goTo} params={params} />
        </Suspense>
      </main>
      <footer className="footer">
        <span>
          VIMIAB03 · Operációs rendszerek · nem hivatalos gyakorlóeszköz. A kérdésbank korábbi hallgatói
          anyagokból származik, hibát tartalmazhat.
        </span>
      </footer>
    </div>
  );
}
