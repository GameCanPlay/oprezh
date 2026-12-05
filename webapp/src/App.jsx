import { useState } from 'react';
import TrueFalseQuiz from './components/TrueFalseQuiz.jsx';
import SchedulingPractice from './components/SchedulingPractice.jsx';
import PagingPractice from './components/PagingPractice.jsx';
import DeadlockPractice from './components/DeadlockPractice.jsx';
import Home from './components/Home.jsx';

const VIEWS = {
  home: { label: 'Kezdőlap', component: Home },
  truefalse: { label: 'Igaz-hamis teszt', component: TrueFalseQuiz },
  scheduling: { label: 'Ütemezés', component: SchedulingPractice },
  paging: { label: 'Lapcsere', component: PagingPractice },
  deadlock: { label: 'Holtpont', component: DeadlockPractice },
};

export default function App() {
  const [view, setView] = useState('home');
  const Current = VIEWS[view].component;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setView('home')}>
          <span className="brand-mark">OS</span>
          <span>OpRendszerek ZH gyakorló</span>
        </button>
        <nav className="nav">
          {Object.entries(VIEWS).map(([key, v]) => (
            <button
              key={key}
              className={`nav-btn ${view === key ? 'active' : ''}`}
              onClick={() => setView(key)}
            >
              {v.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="content">
        <Current goTo={setView} />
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
