import { useState } from 'react';
import { PAGERS } from '../engine/paging.js';

function parseRefs(str) {
  return str
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter((x) => x !== '')
    .map(Number)
    .filter((n) => !Number.isNaN(n));
}

function randomRefString() {
  const len = 12 + Math.floor(Math.random() * 6);
  const maxPage = 5 + Math.floor(Math.random() * 3);
  const refs = [];
  for (let i = 0; i < len; i++) refs.push(Math.floor(Math.random() * maxPage));
  return refs.join(' ');
}

export default function PagingPractice() {
  const [refStr, setRefStr] = useState('7 0 1 2 0 3 0 4 2 3 0 3 2');
  const [frames, setFrames] = useState(3);
  const [algo, setAlgo] = useState('fifo');
  const [result, setResult] = useState(null);

  const refs = parseRefs(refStr);
  const pager = PAGERS[algo];

  const solve = () => {
    if (refs.length === 0) return;
    setResult(pager.fn(refs, frames));
  };

  const randomize = () => {
    setRefStr(randomRefString());
    setResult(null);
  };

  return (
    <div className="panel">
      <h1>Lapcsere</h1>
      <p className="muted">
        Add meg a hivatkozási sorozatot és a keretek számát, válassz algoritmust. A táblázat
        oszloponként egy hivatkozás; a pirossal jelölt oszlop laphiba.
      </p>

      <div className="toolbar">
        <button className="ghost" onClick={randomize}>🎲 Véletlen sorozat</button>
      </div>

      <div className="controls-row wrap">
        <label className="grow">
          Hivatkozási sorozat:{' '}
          <input
            type="text"
            value={refStr}
            onChange={(e) => { setRefStr(e.target.value); setResult(null); }}
            style={{ width: '100%', maxWidth: 480 }}
          />
        </label>
      </div>
      <div className="controls-row">
        <label>
          Keretek száma:{' '}
          <input type="number" min="1" max="8" value={frames} onChange={(e) => { setFrames(Number(e.target.value)); setResult(null); }} style={{ width: 60 }} />
        </label>
        <label>
          Algoritmus:{' '}
          <select value={algo} onChange={(e) => { setAlgo(e.target.value); setResult(null); }}>
            {Object.entries(PAGERS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={solve}>Megoldás</button>
      </div>

      {result && (
        <div className="result">
          <h3>{result.algorithm}</h3>
          <div className="paging-summary">
            <span className="badge fault-badge">Laphibák: {result.faults}</span>
            <span className="badge hit-badge">Találatok: {result.hits}</span>
            <span className="badge">
              Laphiba-arány: {((result.faults / refs.length) * 100).toFixed(0)}%
            </span>
          </div>

          <div className="paging-scroll">
            <table className="paging-table">
              <thead>
                <tr>
                  <th>Hiv.</th>
                  {result.steps.map((s, i) => (
                    <th key={i} className={s.fault ? 'fault-col' : 'hit-col'}>{s.ref}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: frames }).map((_, row) => (
                  <tr key={row}>
                    <td className="frame-label">K{row + 1}</td>
                    {result.steps.map((s, i) => {
                      const val = s.frames[row];
                      const justLoaded = s.fault && val === s.ref;
                      return (
                        <td key={i} className={justLoaded ? 'cell-new' : ''}>
                          {val === null || val === undefined ? '' : val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="fault-row">
                  <td className="frame-label">Hiba?</td>
                  {result.steps.map((s, i) => (
                    <td key={i}>{s.fault ? '✗' : '✓'}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted small">
            ✗ = laphiba (az adott lap nem volt a memóriában), ✓ = találat. A kiemelt cella az éppen
            behozott lap.
          </p>
        </div>
      )}
    </div>
  );
}
