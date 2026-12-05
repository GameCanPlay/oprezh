import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import materials from '../data/anyagok.json';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const BASE = import.meta.env.BASE_URL;
const PDFJS_ASSETS = `${BASE}pdfjs/`;
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const MAX_RESULTS = 300;

function formatSize(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Ékezet- és kisbetű-független kereséshez.
function fold(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function groupMaterials() {
  const groups = new Map();
  for (const m of materials) {
    if (!groups.has(m.group)) groups.set(m.group, []);
    groups.get(m.group).push(m);
  }
  return [...groups.entries()];
}

const GROUPS = groupMaterials();

// Egy PDF-oldal. Csak akkor renderel, ha a látható tartomány közelében van, és
// elengedi a vásznat, ha messzire kerül, hogy a hosszú dokumentumok ne foglaljanak sok memóriát.
function PdfPage({ pdf, pageNumber, width, ratio, pageRef, scrollRootRef }) {
  const holderRef = useRef(null);
  const [near, setNear] = useState(false);
  const [height, setHeight] = useState(Math.round(width * ratio));

  useEffect(() => {
    setHeight(Math.round(width * ratio));
  }, [width, ratio]);

  useEffect(() => {
    const el = holderRef.current;
    // A gyökér a görgetési terület: az ablakhoz mérve a rootMargin hatástalan, mert a
    // .pdf-scroll levágja az oldalakat, így csak a ténylegesen látható oldal renderelődne.
    const io = new IntersectionObserver(
      // Ha egy hívásig többször változott az állapot, a legutolsó bejegyzés az érvényes.
      (entries) => setNear(entries[entries.length - 1].isIntersecting),
      { root: scrollRootRef.current, rootMargin: '1200px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    const holder = holderRef.current;
    if (!near) {
      holder.replaceChildren();
      return undefined;
    }
    let cancelled = false;
    let task = null;
    pdf.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const unscaled = page.getViewport({ scale: 1 });
      const scale = width / unscaled.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: scale * dpr });
      const cssHeight = Math.round(unscaled.height * scale);
      setHeight(cssHeight);
      // Minden rendereléshez új vászon kell: egy vásznon nem futhat egyszerre két render().
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${cssHeight}px`;
      task = page.render({ canvas, viewport });
      task.promise
        .then(() => {
          if (!cancelled) holder.replaceChildren(canvas);
        })
        .catch(() => {
          /* megszakított renderelés */
        });
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, pdf, pageNumber, width]);

  return (
    <div className="pdf-page" ref={pageRef} data-page={pageNumber} style={{ width, height }}>
      <div ref={holderRef} className="pdf-canvas-holder" />
      <span className="pdf-page-num">{pageNumber}</span>
    </div>
  );
}

export default function Materials() {
  const [docId, setDocId] = useState(materials[0]?.id);
  const doc = materials.find((m) => m.id === docId);

  const [pdf, setPdf] = useState(null);
  const [ratio, setRatio] = useState(1.414);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(800);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const scrollRef = useRef(null);
  const pageRefs = useRef([]);
  const textCache = useRef(new Map());
  const searchToken = useRef(0);

  // Dokumentum betöltése.
  useEffect(() => {
    if (!doc) return undefined;
    setPdf(null);
    setError(null);
    setProgress(0);
    setResults(null);
    setSearching(false);
    setCurrentPage(1);
    setPageInput('1');
    textCache.current = new Map();
    searchToken.current += 1;
    pageRefs.current = [];
    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    const task = pdfjsLib.getDocument({
      url: `${BASE}${doc.file}`,
      standardFontDataUrl: `${PDFJS_ASSETS}standard_fonts/`,
      wasmUrl: `${PDFJS_ASSETS}wasm/`,
      iccUrl: `${PDFJS_ASSETS}iccs/`,
    });
    task.onProgress = ({ loaded, total }) => {
      if (total) setProgress(Math.round((loaded / total) * 100));
    };
    let cancelled = false;
    task.promise
      .then(async (loaded) => {
        const first = await loaded.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (cancelled) return;
        setRatio(vp.height / vp.width);
        setPdf(loaded);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || String(e));
      });
    return () => {
      cancelled = true;
      task.destroy();
    };
  }, [doc]);

  // A görgetési terület szélessége (az oldalak ehhez igazodnak).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      // A contentRect már a padding nélküli szélesség.
      setContainerWidth(Math.max(240, Math.floor(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pageWidth = Math.round(containerWidth * zoom);

  const jumpTo = useCallback(
    (n) => {
      if (!pdf) return;
      const page = Math.min(Math.max(1, n), pdf.numPages);
      const el = pageRefs.current[page - 1];
      const scroller = scrollRef.current;
      if (el && scroller) scroller.scrollTop = el.offsetTop - 12;
      setCurrentPage(page);
      setPageInput(String(page));
    },
    [pdf]
  );

  // Nagyításkor maradjunk ugyanazon az oldalon.
  const currentRef = useRef(currentPage);
  currentRef.current = currentPage;
  useEffect(() => {
    const id = requestAnimationFrame(() => jumpTo(currentRef.current));
    return () => cancelAnimationFrame(id);
  }, [pageWidth, jumpTo]);

  // Az aktuális oldal követése görgetéskor.
  const onScroll = () => {
    const scroller = scrollRef.current;
    if (!scroller || !pdf) return;
    // Az az oldal az aktuális, amelyik a látható terület tetejénél van.
    const mark = scroller.scrollTop + 24;
    let page = 1;
    for (let i = 0; i < pageRefs.current.length; i++) {
      const el = pageRefs.current[i];
      if (el && el.offsetTop <= mark) page = i + 1;
      else break;
    }
    if (page !== currentRef.current) {
      setCurrentPage(page);
      setPageInput(String(page));
    }
  };

  const zoomBy = (dir) => {
    const idx = ZOOM_STEPS.findIndex((z) => z >= zoom - 1e-9);
    const next = ZOOM_STEPS[Math.min(Math.max(0, idx + dir), ZOOM_STEPS.length - 1)];
    setZoom(next);
  };

  const getPageText = async (n) => {
    if (!textCache.current.has(n)) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const raw = content.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ');
      textCache.current.set(n, { raw, folded: fold(raw) });
    }
    return textCache.current.get(n);
  };

  const runSearch = async (e) => {
    e?.preventDefault();
    const q = fold(query.trim());
    if (!pdf || q.length < 2) {
      setResults(null);
      return;
    }
    const token = ++searchToken.current;
    setSearching(true);
    const found = [];
    for (let n = 1; n <= pdf.numPages && found.length < MAX_RESULTS; n++) {
      const { raw, folded } = await getPageText(n);
      if (token !== searchToken.current) return;
      let idx = folded.indexOf(q);
      let count = 0;
      let firstIdx = idx;
      while (idx !== -1) {
        count += 1;
        idx = folded.indexOf(q, idx + q.length);
      }
      if (count > 0) {
        // A fold() egybeírt (NFC) ékezetes betűnél nem változtat a szöveg hosszán, ezért a
        // hajtogatott szövegben talált pozíció az eredetiben is (legfeljebb pár karakter eltéréssel)
        // a találat környezetére mutat.
        const start = Math.max(0, firstIdx - 50);
        const snippet = raw.slice(start, firstIdx + q.length + 70);
        found.push({ page: n, count, snippet: `${start > 0 ? '…' : ''}${snippet}…` });
      }
    }
    setResults(found);
    setSearching(false);
  };

  const clearSearch = () => {
    searchToken.current += 1;
    setQuery('');
    setResults(null);
    setSearching(false);
  };

  if (!doc) {
    return (
      <div className="panel">
        <h1>Tananyagok</h1>
        <p className="muted">Nincs elérhető tananyag.</p>
      </div>
    );
  }

  return (
    <div className="materials">
      <aside className="materials-list">
        {GROUPS.map(([group, items]) => (
          <div key={group} className="materials-group">
            <div className="materials-group-title">{group}</div>
            {items.map((m) => (
              <button
                key={m.id}
                className={`materials-item ${m.id === docId ? 'active' : ''}`}
                onClick={() => setDocId(m.id)}
              >
                <span>{m.title}</span>
                <span className="materials-size">{formatSize(m.sizeBytes)}</span>
              </button>
            ))}
          </div>
        ))}
      </aside>

      <section className="materials-viewer">
        <select
          className="materials-select"
          value={docId}
          onChange={(e) => setDocId(e.target.value)}
          aria-label="Tananyag kiválasztása"
        >
          {GROUPS.map(([group, items]) => (
            <optgroup key={group} label={group}>
              {items.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        <div className="pdf-toolbar">
          <div className="pdf-tool-group">
            <button className="ghost" onClick={() => jumpTo(currentPage - 1)} disabled={!pdf}>
              ‹
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                jumpTo(Number(pageInput));
              }}
            >
              <input
                className="pdf-page-input"
                type="number"
                min="1"
                max={pdf?.numPages || 1}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                aria-label="Oldalszám"
              />
            </form>
            <span className="muted">/ {pdf?.numPages ?? '–'}</span>
            <button className="ghost" onClick={() => jumpTo(currentPage + 1)} disabled={!pdf}>
              ›
            </button>
          </div>

          <div className="pdf-tool-group">
            <button className="ghost" onClick={() => zoomBy(-1)} aria-label="Kicsinyítés">
              −
            </button>
            <button className="ghost" onClick={() => setZoom(1)} title="Szélességhez igazítás">
              {Math.round(zoom * 100)}%
            </button>
            <button className="ghost" onClick={() => zoomBy(1)} aria-label="Nagyítás">
              +
            </button>
          </div>

          <form className="pdf-tool-group pdf-search" onSubmit={runSearch}>
            <input
              type="search"
              placeholder="Keresés a dokumentumban"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="primary" type="submit" disabled={!pdf || searching}>
              {searching ? '…' : 'Keresés'}
            </button>
          </form>

          <a className="pdf-open" href={`${BASE}${doc.file}`} target="_blank" rel="noreferrer">
            Megnyitás új lapon
          </a>
        </div>

        {results && (
          <div className="pdf-results">
            <div className="pdf-results-head">
              <span>
                {results.length === 0
                  ? 'Nincs találat.'
                  : `${results.reduce((s, r) => s + r.count, 0)} találat ${results.length} oldalon`}
              </span>
              <button className="ghost" onClick={clearSearch}>
                Bezárás
              </button>
            </div>
            <ul>
              {results.map((r) => (
                <li key={r.page}>
                  <button className="pdf-result" onClick={() => jumpTo(r.page)}>
                    <strong>{r.page}. oldal</strong>
                    {r.count > 1 && <span className="muted"> ({r.count}×)</span>}
                    <span className="pdf-snippet">{r.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="pdf-scroll" ref={scrollRef} onScroll={onScroll}>
          {error && <div className="pdf-status">Nem sikerült betölteni: {error}</div>}
          {!pdf && !error && <div className="pdf-status">Betöltés… {progress}%</div>}
          {pdf &&
            Array.from({ length: pdf.numPages }, (_, i) => (
              <PdfPage
                key={`${doc.id}-${i + 1}`}
                pdf={pdf}
                pageNumber={i + 1}
                width={pageWidth}
                ratio={ratio}
                pageRef={(el) => (pageRefs.current[i] = el)}
                scrollRootRef={scrollRef}
              />
            ))}
        </div>
      </section>
    </div>
  );
}
