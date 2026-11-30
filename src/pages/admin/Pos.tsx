import { useMemo, useState } from 'react';
import { backend } from '../../backend';
import { ScanInput } from '../../components/ScanInput';
import { shopConfig } from '../../config/shop.config';
import { fmtDate, fmtMoney, parseMoney } from '../../core/format';
import type { Order, Product } from '../../core/types';
import { toast } from '../../state/toast';
import { useAction, useAsync } from '../../state/useAsync';
import { PageHead } from './common';

interface Line { product: Product; qty: number }

/** TPV de mostrador: la venta física descuenta el stock en el momento */
export function PosPage() {
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState('');
  const [given, setGiven] = useState('');
  const [lastTicket, setLastTicket] = useState<Order | null>(null);
  const { busy, run } = useAction();
  const { data: products = [] } = useAsync(() => backend.products.list());
  const total = lines.reduce((s, l) => s + l.product.price * l.qty, 0);
  const givenCents = parseMoney(given || '0');
  const change = Number.isNaN(givenCents) ? 0 : givenCents - total;

  const matches = useMemo(() => {
    if (search.trim().length < 2) return [];
    const q = search.toLowerCase();
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 8);
  }, [search, products]);

  const add = (product: Product) => {
    setLines((ls) => {
      const ex = ls.find((l) => l.product.id === product.id);
      if (ex) return ls.map((l) => (l.product.id === product.id ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { product, qty: 1 }];
    });
    if (product.stock <= 0) toast.warn(`Según el sistema no hay stock de "${product.name}". Se registrará como descuadre.`);
  };

  const onScan = async (code: string) => {
    const p = await backend.products.findByBarcode(code).catch(() => null);
    if (!p) return toast.error(`Código ${code} no encontrado`);
    if (!p.active) return toast.error(`"${p.name}" está dado de baja`);
    add(p);
  };

  const charge = (method: 'efectivo' | 'tarjeta_tpv') =>
    run(async () => {
      const order = await backend.orders.posSale({ lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })), paymentMethod: method });
      setLastTicket(order);
      setLines([]);
      setGiven('');
      toast.ok(`Venta #${order.number} cobrada: ${fmtMoney(order.total)}`);
    }, toast.error);

  return (
    <div>
      <PageHead title="Venta en tienda (TPV)" />
      <div className="pos-layout">
        <div className="card">
          <ScanInput onScan={onScan} keepFocus continuousCamera placeholder="Escanea artículos…" />
          <input className="mt" placeholder="…o busca por nombre / SKU" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar producto" />
          {matches.length > 0 && (
            <ul className="pick-list">
              {matches.map((p) => (
                <li key={p.id}><button onClick={() => { add(p); setSearch(''); }}>{p.name} <span className="muted">· {p.stock} ud. · {fmtMoney(p.price)}</span></button></li>
              ))}
            </ul>
          )}
          <table className="table mt">
            <thead><tr><th>Artículo</th><th>Uds.</th><th>Importe</th><th /></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.product.id}>
                  <td>{l.product.name}{l.qty > l.product.stock && <div className="warn-text small">Stock en sistema: {l.product.stock}</div>}</td>
                  <td><input type="number" className="qty" min={1} max={99} value={l.qty} onChange={(e) => setLines((ls) => ls.map((x) => (x.product.id === l.product.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} /></td>
                  <td>{fmtMoney(l.product.price * l.qty)}</td>
                  <td><button className="btn-icon" onClick={() => setLines((ls) => ls.filter((x) => x !== l))} aria-label="Quitar">✕</button></td>
                </tr>
              ))}
              {lines.length === 0 && <tr><td colSpan={4} className="muted">Escanea un artículo para empezar</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card pos-pay">
          <div className="muted">Total</div>
          <div className="pos-total">{fmtMoney(total)}</div>
          <label>Entregado (efectivo)<input inputMode="decimal" value={given} onChange={(e) => setGiven(e.target.value)} placeholder="0,00" /></label>
          {given && <div className={change < 0 ? 'neg' : 'pos'}>Cambio: {fmtMoney(Math.max(0, change))}{change < 0 && ' (falta dinero)'}</div>}
          <button className="btn btn-accent big" disabled={busy || !lines.length || (!!given && change < 0)} onClick={() => charge('efectivo')}>💶 Cobrar en efectivo</button>
          <button className="btn big" disabled={busy || !lines.length} onClick={() => charge('tarjeta_tpv')}>💳 Cobrar con tarjeta (datáfono)</button>
          <button className="btn btn-sm" disabled={!lines.length} onClick={() => setLines([])}>Vaciar ticket</button>
        </div>
      </div>

      {lastTicket && (
        <div className="card mt ticket" id="ticket">
          <div className="center-text">
            <strong>{shopConfig.name}</strong>
            <div className="small">{shopConfig.address}</div>
            <div className="small">Ticket #{lastTicket.number} · {fmtDate(lastTicket.createdAt)}</div>
          </div>
          <table className="table small">
            <tbody>
              {lastTicket.items.map((i) => <tr key={i.productId}><td>{i.qty}×</td><td>{i.name}</td><td>{fmtMoney(i.qty * i.price)}</td></tr>)}
            </tbody>
          </table>
          <div className="row between"><strong>TOTAL (IVA incl.)</strong><strong>{fmtMoney(lastTicket.total)}</strong></div>
          <div className="small">Pago: {lastTicket.paymentMethod === 'efectivo' ? 'Efectivo' : 'Tarjeta'}</div>
          <div className="row gap mt no-print">
            <button className="btn btn-sm" onClick={() => window.print()}>🖨 Imprimir ticket</button>
            <button className="btn btn-sm" onClick={() => setLastTicket(null)}>Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
