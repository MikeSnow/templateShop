// Plugin: Lista de reposición para pedir a proveedores/distribuidores.
// Tiene en cuenta stock mínimo + unidades pedidas por clientes + peticiones abiertas.
import { Link } from 'react-router-dom';
import { backend } from '../backend';
import { fmtMoney } from '../core/format';
import type { ShopPlugin } from '../core/plugins';
import type { Product } from '../core/types';
import { useAsync } from '../state/useAsync';
import { downloadCsv } from './exportCsv';

interface Row { product: Product; backordered: number; requested: number; suggest: number }

async function computeRows(): Promise<Row[]> {
  const [products, orders, requests] = await Promise.all([backend.products.list(), backend.orders.list(), backend.requests.list()]);
  const back = new Map<string, number>();
  for (const o of orders) {
    if (o.status === 'cancelado' || o.status === 'pendiente_pago') continue;
    for (const i of o.items) if (i.backordered) back.set(i.productId, (back.get(i.productId) ?? 0) + i.backordered);
  }
  const req = new Map<string, number>();
  for (const r of requests) if (r.productId && (r.status === 'abierta' || r.status === 'en_gestion')) req.set(r.productId, (req.get(r.productId) ?? 0) + r.qty);
  return products
    .map((p) => {
      const backordered = back.get(p.id) ?? 0;
      const requested = req.get(p.id) ?? 0;
      const target = Math.max(p.minStock * 2, p.minStock + 1);
      const suggest = Math.max(0, target - p.stock) + backordered + requested;
      return { product: p, backordered, requested, suggest };
    })
    .filter((r) => r.product.stock <= r.product.minStock || r.backordered > 0 || r.requested > 0);
}

function ReorderPage() {
  const { data: rows = [] } = useAsync(computeRows);
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const k = r.product.publisher ?? 'Sin fabricante';
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <div>
      <div className="page-head">
        <h1>🚚 Lista de reposición</h1>
        <div className="row gap no-print">
          <button className="btn" onClick={() => downloadCsv('reposicion', [['Fabricante', 'SKU', 'Código', 'Producto', 'Stock', 'Mínimo', 'Pedidos clientes', 'Peticiones', 'Sugerido'], ...rows.map((r) => [r.product.publisher, r.product.sku, r.product.barcode, r.product.name, r.product.stock, r.product.minStock, r.backordered, r.requested, r.suggest])])}>⬇ CSV</button>
          <button className="btn" onClick={() => window.print()}>🖨 Imprimir</button>
        </div>
      </div>
      {rows.length === 0 && <div className="empty">No hace falta reponer nada ahora mismo.</div>}
      {[...groups.entries()].map(([pub, list]) => (
        <section key={pub} className="card mb">
          <h3>{pub}</h3>
          <table className="table small">
            <thead><tr><th>Producto</th><th>Stock</th><th>Mín.</th><th>Pedidos</th><th>Peticiones</th><th>Pedir</th><th>Coste est.</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.product.id}>
                  <td><Link to={`/admin/productos/${r.product.id}`}>{r.product.name}</Link></td>
                  <td className={r.product.stock === 0 ? 'neg' : ''}>{r.product.stock}</td>
                  <td>{r.product.minStock}</td>
                  <td className={r.backordered ? 'warn-text' : ''}>{r.backordered || ''}</td>
                  <td className={r.requested ? 'warn-text' : ''}>{r.requested || ''}</td>
                  <td><strong>{r.suggest}</strong></td>
                  <td>{r.product.cost ? fmtMoney(r.product.cost * r.suggest) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function ReorderWidget() {
  const { data: rows = [] } = useAsync(computeRows);
  const urgent = rows.filter((r) => r.backordered > 0 || r.requested > 0);
  if (!urgent.length) return null;
  return (
    <div className="card">
      <h3>🚚 Artículos que tus clientes están esperando</h3>
      <ul>
        {urgent.slice(0, 8).map((r) => <li key={r.product.id}><Link to={`/admin/productos/${r.product.id}`}>{r.product.name}</Link> — {r.backordered + r.requested} ud. pedidas · stock {r.product.stock}</li>)}
      </ul>
      <Link to="/admin/p/reposicion">Ver lista de reposición →</Link>
    </div>
  );
}

export const reorderPlugin: ShopPlugin = {
  id: 'reorder',
  name: 'Lista de reposición',
  icon: '🚚',
  version: '1.0.0',
  description: 'Calcula qué pedir a cada proveedor según stock mínimo, pedidos de clientes y peticiones abiertas.',
  defaultEnabled: true,
  adminPages: [{ path: 'reposicion', label: 'Reposición', icon: '🚚', Component: ReorderPage }],
  dashboardWidgets: [{ id: 'reorder-widget', Component: ReorderWidget }],
};
