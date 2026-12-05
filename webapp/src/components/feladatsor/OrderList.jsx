// Sorrendbe rakós kérdés: az elemek ▲/▼ gombokkal mozgathatók.
export default function OrderList({ order, onChange }) {
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <ol className="fs-order">
      {order.map((item, i) => (
        <li key={item} className="fs-order-item" data-idx={i}>
          <span className="fs-order-num">{i + 1}.</span>
          <span className="fs-order-text">{item}</span>
          <button
            type="button"
            className="fs-order-btn"
            onClick={() => move(i, -1)}
            disabled={i === 0}
            aria-label="Feljebb"
          >
            ▲
          </button>
          <button
            type="button"
            className="fs-order-btn"
            onClick={() => move(i, 1)}
            disabled={i === order.length - 1}
            aria-label="Lejjebb"
          >
            ▼
          </button>
        </li>
      ))}
    </ol>
  );
}
