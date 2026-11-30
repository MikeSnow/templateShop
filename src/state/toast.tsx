import { useEffect, useState } from 'react';

type Kind = 'ok' | 'error' | 'info' | 'warn';
interface Toast { id: number; kind: Kind; text: string }

let listeners: ((t: Toast[]) => void)[] = [];
let toasts: Toast[] = [];
let seq = 0;

function push(kind: Kind, text: string, ms = 4500) {
  const t = { id: ++seq, kind, text };
  toasts = [...toasts, t];
  listeners.forEach((l) => l(toasts));
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    listeners.forEach((l) => l(toasts));
  }, ms);
}

export const toast = {
  ok: (t: string) => push('ok', t),
  error: (t: unknown) => push('error', t instanceof Error ? t.message : String(t), 6500),
  info: (t: string) => push('info', t),
  warn: (t: string) => push('warn', t, 8000),
};

export function Toaster() {
  const [list, setList] = useState<Toast[]>(toasts);
  useEffect(() => {
    listeners.push(setList);
    return () => {
      listeners = listeners.filter((l) => l !== setList);
    };
  }, []);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>{t.text}</div>
      ))}
    </div>
  );
}
