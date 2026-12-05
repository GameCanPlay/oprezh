import { useEffect, useState } from 'react';

// Léptető a kidolgozott példákhoz. A gombfeliratok szövegesek (a sandbox Chromiumából hiányoznak
// a ⏮ / ⏭ glifák, és mobilon is olvashatóbb). A ← / → billentyű a dobozon belül léptet
// (a doboz tabIndex=0, nincs globális figyelő, hogy a többi nézetet ne zavarja).
// A `resetKey` változásakor (új adat: újragenerálás, véletlen példa, altémaváltás) a lejátszás leáll.
export default function Stepper({ count, index, onChange, resetKey }) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
  }, [resetKey]);

  useEffect(() => {
    if (!playing) return undefined;
    if (index >= count - 1) {
      setPlaying(false);
      return undefined;
    }
    const timer = setTimeout(() => onChange(index + 1), 1200);
    return () => clearTimeout(timer);
  }, [playing, index, count, onChange]);

  const go = (i) => {
    setPlaying(false);
    onChange(Math.max(0, Math.min(count - 1, i)));
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(index - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(index + 1);
    }
  };

  return (
    <div className="okt-stepper" tabIndex={0} onKeyDown={onKeyDown} role="group" aria-label="Léptető">
      <div className="okt-stepper-buttons">
        <button className="ghost" onClick={() => go(0)} disabled={index === 0}>
          Első
        </button>
        <button className="ghost" onClick={() => go(index - 1)} disabled={index === 0}>
          ‹ Előző
        </button>
        <button className="primary" onClick={() => go(index + 1)} disabled={index >= count - 1}>
          Következő ›
        </button>
        <button className="ghost" onClick={() => go(count - 1)} disabled={index >= count - 1}>
          Utolsó
        </button>
        <button className="ghost" onClick={() => setPlaying((p) => !p)} disabled={count < 2 || index >= count - 1}>
          {playing ? 'Szünet' : 'Lejátszás'}
        </button>
      </div>
      <div className="okt-stepper-range">
        <input
          type="range"
          min="0"
          max={Math.max(0, count - 1)}
          value={index}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="Lépés választása"
        />
        <span className="okt-step-count small">
          {index + 1}. / {count} lépés
        </span>
      </div>
      <p className="small muted okt-stepper-hint">
        A balra és jobbra nyíl is léptet, ha a léptető aktív (kattints rá vagy tabulálj ide).
      </p>
    </div>
  );
}
