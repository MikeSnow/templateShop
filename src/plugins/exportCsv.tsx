// Plugin: Exportar a CSV (Excel / gestoría / proveedores)
import { backend } from '../backend';
import type { ShopPlugin } from '../core/plugins';
import { toast } from '../state/toast';

/** Escapa celdas y neutraliza inyección de fórmulas (CSV injection) */
function cell(v: unknown): string {
  let s = v === undefined || v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function downloadCsv(name: string, rows: unknown[][]) {
  const csv = '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  URL.revokeObjectURL(url);
}

const eur = (c?: number) => (c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));

const exporters: { label: string; run(): Promise<void> }[] = [
  {
    label: 'Inventario completo',
    async run() {
      const ps = await backend.products.list({ includeInactive: true });
      downloadCsv('inventario', [
        ['SKU', 'Código barras', 'Nombre', 'Categoría', 'Sistema', 'Facción', 'Fabricante', 'PVP', 'Coste', 'Stock', 'Mínimo', 'Ubicación', 'Activo'],
        ...ps.map((p) => [p.sku, p.barcode, p.name, p.category, p.gameSystem, p.faction, p.publisher, eur(p.price), eur(p.cost), p.stock, p.minStock, p.location, p.active ? 'sí' : 'no']),
      ]);
    },
  },
  {
    label: 'Pedidos y ventas',
    async run() {
      const os = await backend.orders.list();
      downloadCsv('pedidos', [
        ['Número', 'Fecha', 'Canal', 'Cliente', 'Email', 'Estado', 'Pago', 'Subtotal', 'Envío', 'Total', 'Artículos'],
        ...os.map((o) => [o.number, o.createdAt, o.channel, o.customerName, o.customerEmail, o.status, o.paymentMethod, eur(o.subtotal), eur(o.shippingCost), eur(o.total), o.items.map((i) => `${i.qty}x ${i.name}`).join(' | ')]),
      ]);
    },
  },
  {
    label: 'Movimientos de stock',
    async run() {
      const ms = await backend.inventory.movements(undefined, 100000);
      downloadCsv('movimientos', [['Fecha', 'Producto', 'Tipo', 'Cantidad', 'Stock tras', 'Usuario', 'Nota'], ...ms.map((m) => [m.createdAt, m.productName, m.type, m.delta, m.stockAfter, m.userName, m.note])]);
    },
  },
];

function ExportPage() {
  return (
    <div>
      <div className="page-head"><h1>⬇ Exportar datos</h1></div>
      <p className="muted">Descarga en CSV (separador “;”, compatible con Excel en español).</p>
      <div className="row gap wrap">
        {exporters.map((e) => (
          <button key={e.label} className="btn" onClick={() => e.run().catch(toast.error)}>{e.label}</button>
        ))}
      </div>
    </div>
  );
}

export const exportPlugin: ShopPlugin = {
  id: 'export-csv',
  name: 'Exportar CSV',
  icon: '⬇',
  version: '1.0.0',
  description: 'Exporta inventario, pedidos y movimientos a CSV para Excel, contabilidad o proveedores.',
  defaultEnabled: true,
  adminPages: [{ path: 'exportar', label: 'Exportar', icon: '⬇', Component: ExportPage }],
};
