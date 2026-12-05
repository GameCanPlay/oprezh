import { useRef, useState } from 'react';
import { QuestionText } from './template.jsx';

const DRAG_THRESHOLD = 5; // px; ez alatt a mozdulat koppintásnak számít

// Behúzós és kódösszeállítós kérdés: elemkészlet (paletta) és helyek. Az elemek többször is
// felhasználhatók. Elhelyezés húzással (Pointer Events: egér és érintés egyformán) vagy
// koppintással (elem kiválasztása, majd koppintás a helyre). Kitöltött helyre koppintva az elem kikerül.
export default function DragBlanks({ q, response, onChange }) {
  const values = response || q.blanks.map(() => null);
  const rootRef = useRef(null);
  const dragRef = useRef(null); // {value, x0, y0, moved, pointerId}
  const slotDown = useRef(null); // a helyen lenyomott mutató: {slot, pointerId}
  const [selected, setSelected] = useState(null);
  const [ghost, setGhost] = useState(null); // {value, x, y}
  const [hoverSlot, setHoverSlot] = useState(null);

  const place = (slot, value) => {
    const next = [...values];
    next[slot] = value;
    onChange(next);
  };

  const slotAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const slotEl = el && el.closest('[data-slot]');
    if (!slotEl || !rootRef.current || !rootRef.current.contains(slotEl)) return null;
    return Number(slotEl.dataset.slot);
  };

  const onPointerDown = (e, value) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = { value, x0: e.clientX, y0: e.clientY, moved: false, pointerId: e.pointerId };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* nem minden környezet támogatja */
    }
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_THRESHOLD) return;
    d.moved = true;
    e.preventDefault();
    setGhost({ value: d.value, x: e.clientX, y: e.clientY });
    setHoverSlot(slotAt(e.clientX, e.clientY));
  };

  const endDrag = (e, cancelled) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setGhost(null);
    setHoverSlot(null);
    if (cancelled) return;
    if (!d.moved) {
      toggleSelected(d.value); // koppintás vagy kattintás
      return;
    }
    const slot = slotAt(e.clientX, e.clientY);
    if (slot !== null) {
      place(slot, d.value);
      setSelected(null);
    }
  };

  const toggleSelected = (value) => setSelected((s) => (s === value ? null : value));

  // A mutatós koppintást a pointerup kezeli (a böngésző húzás után a click-et elnyelheti);
  // a click itt csak a billentyűzetes (Enter/szóköz, detail === 0) kiválasztásra szolgál.
  const onChipClick = (e, value) => {
    if (e.detail === 0) toggleSelected(value);
  };

  const onSlotClick = (i) => {
    if (selected !== null) {
      place(i, selected);
      setSelected(null);
    } else if (values[i] !== null && values[i] !== undefined) {
      place(i, null);
    }
  };

  const renderSlot = (i) => {
    const v = values[i];
    const filled = v !== null && v !== undefined;
    return (
      <button
        type="button"
        className={`fs-slot ${filled ? 'filled' : ''} ${hoverSlot === i ? 'hover' : ''} ${
          selected !== null ? 'target' : ''
        }`}
        data-slot={i}
        onPointerDown={(e) => {
          slotDown.current = { slot: i, pointerId: e.pointerId };
        }}
        onPointerUp={(e) => {
          const d = slotDown.current;
          slotDown.current = null;
          if (d && d.slot === i && d.pointerId === e.pointerId) onSlotClick(i);
        }}
        onPointerCancel={() => {
          slotDown.current = null;
        }}
        onClick={(e) => {
          if (e.detail === 0) onSlotClick(i); // billentyűzet
        }}
        title={filled ? 'Koppints a kivételhez' : 'Ide kerül a kiválasztott elem'}
      >
        {filled ? v : `${i + 1}.`}
      </button>
    );
  };

  const renderRows = () =>
    q.blanks.map((b, i) => (
      <div key={i} className="fs-row">
        <span className="fs-row-prompt">{b.prompt}</span>
        {renderSlot(i)}
      </div>
    ));

  return (
    <div ref={rootRef} className="fs-drag">
      <QuestionText q={q} renderSlot={renderSlot} renderRows={renderRows} />
      <div className="fs-palette-hint muted small">
        Húzd az elemet a helyére, vagy koppints rá, majd a helyre (ha a hely nem látszik, a kiválasztás után görgess oda). A betett elemre koppintva kiveheted.
        Egy elem többször is felhasználható.
      </div>
      <div className="fs-palette">
        {q.options.map((opt) => (
          <button
            type="button"
            key={opt}
            className={`fs-chip ${selected === opt ? 'on' : ''}`}
            onPointerDown={(e) => onPointerDown(e, opt)}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => endDrag(e, false)}
            onPointerCancel={(e) => endDrag(e, true)}
            onClick={(e) => onChipClick(e, opt)}
          >
            {opt}
          </button>
        ))}
      </div>
      {ghost && (
        <span className="fs-chip fs-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
          {ghost.value}
        </span>
      )}
    </div>
  );
}
