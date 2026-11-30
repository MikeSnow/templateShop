import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CartLine } from '../core/types';

interface CartState {
  lines: CartLine[];
  count: number;
  add(productId: string, qty?: number): void;
  setQty(productId: string, qty: number): void;
  remove(productId: string): void;
  clear(): void;
}

const KEY = 'ts.cart';
const Ctx = createContext<CartState | null>(null);

function load(): CartLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    // El carrito viene de localStorage: lo validamos antes de usarlo
    return raw
      .filter((l): l is CartLine => typeof l?.productId === 'string' && Number.isInteger(l?.qty) && l.qty > 0 && l.qty <= 99)
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(load);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(lines)), [lines]);

  const value: CartState = {
    lines,
    count: lines.reduce((s, l) => s + l.qty, 0),
    add: (productId, qty = 1) =>
      setLines((ls) => {
        const ex = ls.find((l) => l.productId === productId);
        if (ex) return ls.map((l) => (l.productId === productId ? { ...l, qty: Math.min(99, l.qty + qty) } : l));
        return [...ls, { productId, qty: Math.min(99, qty) }];
      }),
    setQty: (productId, qty) => setLines((ls) => ls.map((l) => (l.productId === productId ? { ...l, qty: Math.max(1, Math.min(99, qty)) } : l))),
    remove: (productId) => setLines((ls) => ls.filter((l) => l.productId !== productId)),
    clear: () => setLines([]),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart fuera de CartProvider');
  return c;
}
