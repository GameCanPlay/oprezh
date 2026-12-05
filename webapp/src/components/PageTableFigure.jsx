// Laptábla-ábra a ZH elrendezésében: bal oldalt a laptábla és a diszk blokk leíró, jobbra a kerettábla,
// vaddr esetén fölöttük a virtuális cím. Séma: { pages: [{page, frame, valid, device, block}],
// frames: [{frame, state, acc, dirty}], vaddr?: {page, offset} }; null frame = „-”, null device = üres cella.
// highlight (opcionális): { pages: [lapszám…], frames: [keretszám…] } — ezek a sorok kiemelve jelennek meg.

const show = (v) => (v === null || v === undefined ? '' : v);

export default function PageTableFigure({ figure, highlight }) {
  const hlPages = new Set(highlight?.pages || []);
  const hlFrames = new Set(highlight?.frames || []);
  return (
    <div className="pt-figure">
      {figure.vaddr && (
        <div className="pt-vaddr">
          <span className="pt-vaddr-label">virtuális cím:</span>
          <table className="pt-table">
            <thead>
              <tr>
                <th scope="col">lapszám</th>
                <th scope="col">eltolás</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{figure.vaddr.page}</td>
                <td>{figure.vaddr.offset}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="pt-tables">
        <table className="pt-table pt-pages">
          <caption>laptábla és diszk blokk leíró</caption>
          <thead>
            <tr>
              <th scope="col"><span className="pt-sr">lap</span></th>
              <th scope="col">keret</th>
              <th scope="col">valid</th>
              <th scope="col" className="pt-disk-start">eszköz</th>
              <th scope="col">blokk</th>
            </tr>
          </thead>
          <tbody>
            {figure.pages.map((p) => (
              <tr key={p.page} className={hlPages.has(p.page) ? 'pt-hl' : undefined}>
                <th scope="row" className="pt-num">{p.page}.</th>
                <td className="pt-frame">{p.frame === null ? '-' : p.frame}</td>
                <td>{p.valid ? 'I' : 'N'}</td>
                <td className="pt-disk-start">{show(p.device)}</td>
                <td>{show(p.block)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="pt-table pt-frames">
          <caption>kerettábla</caption>
          <thead>
            <tr>
              <th scope="col"><span className="pt-sr">keret</span></th>
              <th scope="col">állapot</th>
              <th scope="col">acc</th>
              <th scope="col">dirty</th>
            </tr>
          </thead>
          <tbody>
            {figure.frames.map((f) => (
              <tr key={f.frame} className={hlFrames.has(f.frame) ? 'pt-hl' : undefined}>
                <th scope="row" className="pt-num">{f.frame}.</th>
                <td>{f.state}</td>
                <td>{f.acc}</td>
                <td>{f.dirty ? 1 : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
