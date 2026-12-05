import { useEffect, useRef, useState } from 'react';

// Visszaszámláló egy határidőig (Date.now() alapú, így a háttérbe tett lap vagy egy kihagyott
// tick után is pontos). Lejáratkor egyszer meghívja az onExpire-t. deadline = null: áll.
export default function useCountdown(deadline, onExpire) {
  const [now, setNow] = useState(() => Date.now());
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;

  useEffect(() => {
    if (deadline === null) return undefined;
    setNow(Date.now());
    let fired = false;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (!fired && t >= deadline) {
        fired = true;
        clearInterval(id);
        expireRef.current?.();
      }
    }, 250);
    return () => clearInterval(id);
  }, [deadline]);

  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
