import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../../backend';
import { shopConfig } from '../../config/shop.config';
import { fmtDate, fmtMoney, movementLabel, orderStatusLabel, requestStatusLabel } from '../../core/format';
import { usePlugins } from '../../core/plugins';
import type { CustomerRequest, MovementType, OrderStatus, Product, RequestStatus, Role } from '../../core/types';
import { Empty, ProductImage, Stat, StockBadge } from '../../components/ui';
import { useAuth } from '../../state/auth';
import { toast } from '../../state/toast';
import { useAction, useAsync } from '../../state/useAsync';
import { PageHead } from './common';

// ---------------------------------------------------------------- Dashboard
export function DashboardPage() {
  const { data: s } = useAsync(() => backend.admin.stats());
  const { data: notifs = [] } = useAsync(() => backend.notifications.list());
  const { data: low = [] } = useAsync(() => backend.products.list({ onlyLowStock: true }));
  const { enabled } = usePlugins();
  const widgets = enabled.flatMap((p) => p.dashboardWidgets ?? []);
  const unread = notifs.filter((n) => !n.read).slice(0, 8);
  return (
    <div>
      <PageHead title="Panel">
        <Link to="/admin/escanear" className="btn btn-accent">▥ Escanear</Link>
        <Link to="/admin/tpv" className="btn">🧾 Vender</Link>
        <Link to="/admin/productos/nuevo" className="btn">➕ Alta</Link>
      </PageHead>
      {s && (
        <div className="stats">
          <Stat label="Ventas hoy" value={fmtMoney(s.salesToday)} />
          <Stat label="Ventas del mes" value={fmtMoney(s.salesMonth)} />
          <Stat label="Pedidos por preparar" value={s.pendingOrders} to="/admin/pedidos" tone={s.pendingOrders ? 'warn' : undefined} />
          <Stat label="Pedidos esperando stock" value={s.waitingStockOrders} to="/admin/pedidos?estado=esperando_stock" tone={s.waitingStockOrders ? 'danger' : undefined} />
          <Stat label="Peticiones abiertas" value={s.openRequests} to="/admin/peticiones" tone={s.openRequests ? 'warn' : undefined} />
          <Stat label="Stock bajo" value={s.lowStock} to="/admin/productos?bajo=1" tone={s.lowStock ? 'warn' : undefined} />
          <Stat label="Agotados" value={s.outOfStock} to="/admin/productos?bajo=1" tone={s.outOfStock ? 'danger' : undefined} />
          <Stat label="Unidades en stock" value={s.units} />
          <Stat label="Valor del stock (coste)" value={fmtMoney(s.stockValue)} />
          <Stat label="Productos activos" value={`${s.activeProducts} / ${s.products}`} to="/admin/productos" />
        </div>
      )}
      <div className="cols mt">
        <section className="card">
          <div className="row between center"><h3>Avisos sin leer</h3>{unread.length > 0 && <button className="btn btn-sm" onClick={() => backend.notifications.markRead('all')}>Marcar leídos</button>}</div>
          {unread.length === 0 && <p className="muted">Todo al día ✔</p>}
          <ul className="notif-list">
            {unread.map((n) => (
              <li key={n.id} className={`notif notif-${n.kind}`}>
                {n.link ? <Link to={n.link} onClick={() => backend.notifications.markRead(n.id)}><strong>{n.title}</strong><span>{n.body}</span></Link> : <><strong>{n.title}</strong><span>{n.body}</span></>}
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h3>Reponer</h3>
          {low.length === 0 && <p className="muted">Nada por debajo del mínimo.</p>}
          <table className="table small">
            <tbody>
              {low.slice(0, 12).map((p) => (
                <tr key={p.id}><td><Link to={`/admin/productos/${p.id}`}>{p.name}</Link></td><td className={p.stock === 0 ? 'neg' : ''}>{p.stock}</td><td className="muted">mín. {p.minStock}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      {widgets.map((W) => <div key={W.id} className="mt"><W.Component /></div>)}
    </div>
  );
}

// ---------------------------------------------------------------- Inventario
export function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [cat, setCat] = useState('');
  const [inactive, setInactive] = useState(false);
  const low = params.get('bajo') === '1';
  const { data: products = [], reload, setData } = useAsync(() => backend.products.list({ includeInactive: inactive, onlyLowStock: low }), [inactive, low]);
  const filtered = useMemo(() => {
    const t = q.toLowerCase();
    return products.filter((p) => (!cat || p.category === cat) && (!t || [p.name, p.sku, p.barcode, p.gameSystem, p.publisher, p.location].some((x) => x?.toLowerCase().includes(t))));
  }, [products, q, cat]);

  const quick = async (p: Product, delta: number) => {
    try {
      const r = await backend.inventory.adjust(p.id, delta, delta > 0 ? 'entrada' : 'salida', 'Ajuste rápido desde inventario');
      setData(products.map((x) => (x.id === p.id ? r.product : x)));
      if (r.demand.totalUnits) toast.warn(`¡"${p.name}" tiene ${r.demand.totalUnits} ud. pedidas por clientes! Revisa avisos.`);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div>
      <PageHead title={`Inventario (${filtered.length})`}>
        <Link to="/admin/productos/nuevo" className="btn btn-accent">➕ Alta de producto</Link>
      </PageHead>
      <div className="filters">
        <input placeholder="Buscar nombre, SKU, código, ubicación…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas las categorías</option>
          {shopConfig.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={low} onChange={(e) => { const n = new URLSearchParams(params); if (e.target.checked) n.set('bajo', '1'); else n.delete('bajo'); setParams(n); }} /> Solo stock bajo</label>
        <label className="check"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Incluir dados de baja</label>
        <button className="btn btn-sm" onClick={reload}>↻</button>
      </div>
      {filtered.length === 0 && <Empty>No hay productos. <Link to="/admin/productos/nuevo">Da de alta el primero</Link> o carga la demo en Ajustes.</Empty>}
      <div className="table-wrap">
        <table className="table inventory">
          <thead><tr><th /><th>Producto</th><th>Código / SKU</th><th>Categoría</th><th>Ubic.</th><th>PVP</th><th>Stock</th><th>Estado</th></tr></thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} className={!p.active ? 'inactive' : ''}>
                <td><ProductImage product={p} className="thumb" /></td>
                <td><Link to={`/admin/productos/${p.id}`}>{p.name}</Link><div className="muted small">{[p.gameSystem, p.publisher].filter(Boolean).join(' · ')}</div></td>
                <td className="small"><code>{p.barcode ?? '—'}</code><div className="muted">{p.sku}</div></td>
                <td className="small">{p.category}</td>
                <td className="small">{p.location}</td>
                <td>{fmtMoney(p.price)}</td>
                <td>
                  <div className="stepper">
                    <button onClick={() => quick(p, -1)} disabled={p.stock <= 0 || !p.active} aria-label="Restar uno">−</button>
                    <strong className={p.stock <= p.minStock ? 'neg' : ''}>{p.stock}</strong>
                    <button onClick={() => quick(p, 1)} disabled={!p.active} aria-label="Sumar uno">+</button>
                  </div>
                </td>
                <td><StockBadge product={p} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Pedidos
const STATUS_TABS: (OrderStatus | '')[] = ['', 'pendiente_pago', 'pagado', 'esperando_stock', 'preparando', 'listo_recogida', 'enviado', 'completado', 'cancelado'];

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('estado') ?? '') as OrderStatus | '';
  const [channel, setChannel] = useState<'' | 'online' | 'tienda'>('');
  const { data: orders = [] } = useAsync(() => backend.orders.list({ status: status || undefined }), [status]);
  const list = orders.filter((o) => !channel || o.channel === channel);
  return (
    <div>
      <PageHead title="Pedidos">
        <select value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
          <option value="">Todos los canales</option>
          <option value="online">Online</option>
          <option value="tienda">Tienda física</option>
        </select>
      </PageHead>
      <div className="tabs">
        {STATUS_TABS.map((s) => (
          <button key={s} className={s === status ? 'active' : ''} onClick={() => setParams(s ? { estado: s } : {})}>{s ? orderStatusLabel[s] : 'Todos'}</button>
        ))}
      </div>
      {list.length === 0 && <Empty>No hay pedidos en este estado.</Empty>}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>#</th><th>Fecha</th><th>Cliente</th><th>Canal</th><th>Artículos</th><th>Total</th><th>Estado</th></tr></thead>
          <tbody>
            {list.map((o) => (
              <tr key={o.id}>
                <td><Link to={`/admin/pedidos/${o.id}`}>#{o.number}</Link></td>
                <td className="small">{fmtDate(o.createdAt)}</td>
                <td>{o.customerName}</td>
                <td className="small">{o.channel === 'online' ? (o.shipping === 'envio' ? '🌐 Envío' : '🌐 Recogida') : '🏪 Mostrador'}</td>
                <td className="small">{o.items.reduce((s, i) => s + i.qty, 0)} ud.{o.items.some((i) => i.backordered) && <span className="warn-text"> · faltan {o.items.reduce((s, i) => s + i.backordered, 0)}</span>}</td>
                <td>{fmtMoney(o.total)}</td>
                <td><span className={`badge st-${o.status}`}>{orderStatusLabel[o.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pagado: ['preparando'],
  esperando_stock: ['preparando'],
  preparando: ['listo_recogida', 'enviado'],
  listo_recogida: ['completado'],
  enviado: ['completado'],
  pendiente_pago: [],
};

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const { data: order, setData, reload } = useAsync(() => backend.orders.get(id), [id]);
  const { data: stockMap = {} } = useAsync(async () => {
    if (!order) return {};
    const entries = await Promise.all(order.items.map(async (i) => [i.productId, (await backend.products.get(i.productId))?.stock ?? 0] as const));
    return Object.fromEntries(entries) as Record<string, number>;
  }, [order?.id, order?.updatedAt]);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  if (!order) return <p className="muted">Cargando…</p>;

  const setStatus = (s: OrderStatus) => run(async () => { setData(await backend.orders.setStatus(order.id, s, note || undefined)); setNote(''); toast.ok(`Pedido → ${orderStatusLabel[s]}`); }, toast.error);
  const nextStates = order.status === 'pendiente_pago' && order.paymentMethod === 'pago_recogida' ? ['preparando' as OrderStatus] : NEXT[order.status] ?? [];
  const closed = order.status === 'cancelado' || order.status === 'completado';

  return (
    <div>
      <PageHead title={`Pedido #${order.number}`}>
        <span className={`badge st-${order.status}`}>{orderStatusLabel[order.status]}</span>
        <button className="btn btn-sm" onClick={() => window.print()}>🖨 Imprimir</button>
      </PageHead>
      <div className="cols">
        <section className="card">
          <h3>Artículos</h3>
          <table className="table">
            <thead><tr><th>Artículo</th><th>Uds.</th><th>Precio</th><th>Pendiente</th><th /></tr></thead>
            <tbody>
              {order.items.map((i) => (
                <tr key={i.productId}>
                  <td><Link to={`/admin/productos/${i.productId}`}>{i.name}</Link></td>
                  <td>{i.qty}</td>
                  <td>{fmtMoney(i.price * i.qty)}</td>
                  <td>{i.backordered > 0 ? <span className="warn-text">{i.backordered} sin stock (hay {stockMap[i.productId] ?? '…'})</span> : '✔'}</td>
                  <td>
                    {i.backordered > 0 && (stockMap[i.productId] ?? 0) > 0 && !closed && (
                      <button className="btn btn-sm btn-accent" onClick={() => run(async () => { const r = await backend.inventory.allocateBackorders(i.productId); toast.ok(`Asignadas ${r.allocated} ud.`); reload(); }, toast.error)}>Asignar stock</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="summary">
            <div className="row between"><span>Subtotal</span><span>{fmtMoney(order.subtotal)}</span></div>
            <div className="row between"><span>Envío</span><span>{fmtMoney(order.shippingCost)}</span></div>
            <div className="row between total"><span>Total</span><strong>{fmtMoney(order.total)}</strong></div>
          </div>
        </section>
        <section className="card">
          <h3>Cliente y entrega</h3>
          <p><strong>{order.customerName}</strong>{order.customerEmail && <> · {order.customerEmail}</>}</p>
          <p>{order.channel === 'tienda' ? 'Venta en mostrador' : order.shipping === 'envio' ? `Envío a: ${order.address}` : 'Recogida en tienda'}</p>
          <p className="small">Pago: {order.paymentMethod}{order.paymentRef && <> · <code>{order.paymentRef}</code></>}</p>
          {order.notes && <p className="note">Nota del cliente: {order.notes}</p>}
          {!closed && (
            <div className="form mt no-print">
              <label>Nota para el cambio de estado (se envía al cliente)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
              <div className="row gap wrap">
                {nextStates.map((s) => <button key={s} className="btn btn-accent" disabled={busy} onClick={() => setStatus(s)}>→ {orderStatusLabel[s]}</button>)}
              </div>
              <div className="row gap mt">
                <input placeholder="Motivo de cancelación" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="btn btn-danger" disabled={busy || reason.length < 3} onClick={() => run(async () => { setData(await backend.orders.cancel(order.id, reason)); toast.ok('Pedido cancelado y stock devuelto'); }, toast.error)}>Cancelar pedido</button>
              </div>
            </div>
          )}
          <h3 className="mt">Historial</h3>
          <ul className="history">
            {order.history.map((h, i) => <li key={i}><span className="muted small">{fmtDate(h.at)}</span> {orderStatusLabel[h.status]} <span className="muted">· {h.by}</span>{h.note && <div className="small">{h.note}</div>}</li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Peticiones
export function RequestsPage() {
  const [status, setStatus] = useState<RequestStatus | ''>('');
  const { data: list = [], reload } = useAsync(() => backend.requests.list({ status: status || undefined }), [status]);
  const { data: products = [] } = useAsync(() => backend.products.list({ includeInactive: true }));
  return (
    <div>
      <PageHead title="Peticiones de clientes" />
      <div className="tabs">
        {(['', 'abierta', 'en_gestion', 'disponible', 'cerrada', 'rechazada'] as const).map((s) => (
          <button key={s} className={s === status ? 'active' : ''} onClick={() => setStatus(s)}>{s ? requestStatusLabel[s] : 'Todas'}</button>
        ))}
      </div>
      {list.length === 0 && <Empty>No hay peticiones.</Empty>}
      <div className="request-grid">
        {list.map((r) => <RequestCard key={r.id} request={r} products={products} onSaved={reload} />)}
      </div>
    </div>
  );
}

function RequestCard({ request: r, products, onSaved }: { request: CustomerRequest; products: Product[]; onSaved(): void }) {
  const [st, setSt] = useState<RequestStatus>(r.status);
  const [note, setNote] = useState(r.adminNote ?? '');
  const [pid, setPid] = useState(r.productId ?? '');
  const { busy, run } = useAction();
  const linked = products.find((p) => p.id === pid);
  const nav = useNavigate();
  return (
    <div className="card">
      <div className="row between"><strong>{r.customerName}</strong><span className={`badge rq-${r.status}`}>{requestStatusLabel[r.status]}</span></div>
      <div className="muted small">{r.customerEmail} · {fmtDate(r.createdAt)}</div>
      <p><strong>{r.qty}×</strong> {r.text}</p>
      <label className="small">Producto del catálogo
        <select value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">— Sin vincular —</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock} ud.)</option>)}
        </select>
      </label>
      {linked && <div className={`small ${linked.stock >= r.qty ? 'pos' : 'warn-text'}`}>Stock actual: {linked.stock} ud.{linked.stock >= r.qty && ' → ¡puedes avisar al cliente!'}</div>}
      {!pid && <button className="btn btn-sm mt" onClick={() => nav('/admin/productos/nuevo')}>➕ Dar de alta este artículo</button>}
      <div className="two mt">
        <label className="small">Estado
          <select value={st} onChange={(e) => setSt(e.target.value as RequestStatus)}>
            {(['abierta', 'en_gestion', 'disponible', 'cerrada', 'rechazada'] as const).map((s) => <option key={s} value={s}>{requestStatusLabel[s]}</option>)}
          </select>
        </label>
        <label className="small">Nota al cliente<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Llega el jueves…" /></label>
      </div>
      <button className="btn btn-sm btn-accent mt" disabled={busy} onClick={() => run(async () => { await backend.requests.update(r.id, { status: st, adminNote: note, productId: pid || null }); toast.ok('Petición actualizada (cliente notificado si cambió el estado)'); onSaved(); }, toast.error)}>Guardar</button>
    </div>
  );
}

// ---------------------------------------------------------------- Movimientos
export function MovementsPage() {
  const [type, setType] = useState<MovementType | ''>('');
  const { data = [] } = useAsync(() => backend.inventory.movements(undefined, 1000));
  const list = data.filter((m) => !type || m.type === type);
  return (
    <div>
      <PageHead title="Movimientos de stock">
        <select value={type} onChange={(e) => setType(e.target.value as MovementType | '')}>
          <option value="">Todos los tipos</option>
          {Object.entries(movementLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </PageHead>
      <div className="table-wrap">
        <table className="table small">
          <thead><tr><th>Fecha</th><th>Producto</th><th>Tipo</th><th>Cant.</th><th>Stock</th><th>Usuario</th><th>Nota</th></tr></thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.id}>
                <td>{fmtDate(m.createdAt)}</td>
                <td><Link to={`/admin/productos/${m.productId}`}>{m.productName}</Link></td>
                <td>{movementLabel[m.type]}</td>
                <td className={m.delta > 0 ? 'pos' : m.delta < 0 ? 'neg' : ''}>{m.delta > 0 ? '+' : ''}{m.delta}</td>
                <td>{m.stockAfter}</td>
                <td>{m.userName}</td>
                <td className="muted">{m.note}{m.orderId && <> · <Link to={`/admin/pedidos/${m.orderId}`}>pedido</Link></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Usuarios
export function UsersPage() {
  const { user } = useAuth();
  const { data: users = [], setData } = useAsync(() => backend.auth.listUsers());
  const { data: orders = [] } = useAsync(() => backend.orders.list());
  const isAdmin = user?.role === 'admin';
  const spent = (uid: string) => orders.filter((o) => o.customerId === uid && o.status !== 'cancelado' && o.status !== 'pendiente_pago').reduce((s, o) => s + o.total, 0);
  return (
    <div>
      <PageHead title={`Clientes y personal (${users.length})`} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Nombre</th><th>Email</th><th>Alta</th><th>Compras</th><th>Rol</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td className="small">{fmtDate(u.createdAt)}</td>
                <td>{fmtMoney(spent(u.id))}</td>
                <td>
                  {isAdmin ? (
                    <select value={u.role} onChange={async (e) => { try { const nu = await backend.auth.setRole(u.id, e.target.value as Role); setData(users.map((x) => (x.id === u.id ? nu : x))); toast.ok('Rol actualizado'); } catch (err) { toast.error(err); } }}>
                      <option value="customer">Cliente</option>
                      <option value="staff">Dependiente</option>
                      <option value="admin">Administrador</option>
                    </select>
                  ) : u.role}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Para añadir un dependiente: que se registre como cliente y después cámbiale el rol a “Dependiente”.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Plugins
export function PluginsPage() {
  const { all, isEnabled, setEnabled } = usePlugins();
  const { user } = useAuth();
  return (
    <div>
      <PageHead title="Plugins" />
      <p className="muted">Funciones opcionales que se pueden activar sin tocar el núcleo de la tienda. Para crear uno nuevo, consulta <code>docs/PLUGINS.md</code>.</p>
      <div className="request-grid">
        {all.map((p) => (
          <div key={p.id} className="card">
            <div className="row between center">
              <h3>{p.icon} {p.name}</h3>
              <label className="switch">
                <input type="checkbox" checked={isEnabled(p.id)} disabled={user?.role !== 'admin'} onChange={(e) => setEnabled(p.id, e.target.checked).then(() => toast.ok(e.target.checked ? 'Plugin activado' : 'Plugin desactivado'), toast.error)} />
                <span />
              </label>
            </div>
            <p className="muted">{p.description}</p>
            <div className="small muted">v{p.version} · {p.adminPages?.length ?? 0} página(s) · {p.productActions?.length ?? 0} acción(es)</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PluginRoute() {
  const { path = '' } = useParams();
  const { enabled } = usePlugins();
  const page = enabled.flatMap((p) => p.adminPages ?? []).find((p) => p.path === path);
  if (!page) return <Empty>Plugin no encontrado o desactivado.</Empty>;
  return <page.Component />;
}

// ---------------------------------------------------------------- Ajustes
export function SettingsPage() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const [confirm, setConfirm] = useState('');
  const { busy, run } = useAction();
  const { data: audit = [] } = useAsync(() => (user?.role === 'admin' ? backend.admin.audit(100) : Promise.resolve([])));
  const isAdmin = user?.role === 'admin';
  return (
    <div>
      <PageHead title="Ajustes" />
      <div className="cols">
        <section className="card form">
          <h3>Datos</h3>
          <button className="btn" disabled={busy} onClick={() => run(async () => { await backend.admin.seedDemo(); toast.ok('Catálogo de demostración cargado'); }, toast.error)}>Cargar catálogo de demostración</button>
          {isAdmin && (
            <>
              <button className="btn" disabled={busy} onClick={() => run(async () => {
                const json = await backend.admin.exportAll();
                const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
                const a = Object.assign(document.createElement('a'), { href: url, download: `copia-tienda-${new Date().toISOString().slice(0, 10)}.json` });
                a.click();
                URL.revokeObjectURL(url);
              }, toast.error)}>⬇ Descargar copia de seguridad</button>
              <p className="muted small">La copia incluye datos personales de clientes y los hashes de contraseñas: guárdala en un lugar seguro.</p>
              <label>Restaurar copia
                <input type="file" accept="application/json" onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  run(async () => { await backend.admin.importAll(await f.text()); await refresh(); toast.ok('Copia restaurada'); }, toast.error);
                }} />
              </label>
              <hr />
              <label>Borrar TODOS los datos (escribe BORRAR)<input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
              <button className="btn btn-danger" disabled={confirm !== 'BORRAR' || busy} onClick={() => run(async () => { await backend.admin.resetAll(); await refresh(); nav('/setup'); }, toast.error)}>Borrar todo</button>
            </>
          )}
        </section>
        <section className="card">
          <h3>Configuración de la plantilla</h3>
          <p className="muted small">Nombre, categorías, sistemas de juego y palabras clave del autocompletado se definen en <code>src/config/shop.config.ts</code>.</p>
          <dl className="kv">
            <dt>Tienda</dt><dd>{shopConfig.name}</dd>
            <dt>Backend</dt><dd>{backend.kind === 'local' ? 'Local (navegador) — prototipo' : backend.kind}</dd>
            <dt>Categorías</dt><dd>{shopConfig.categories.length}</dd>
            <dt>Sistemas</dt><dd>{shopConfig.gameSystems.length}</dd>
          </dl>
          {isAdmin && (
            <>
              <h3 className="mt">Registro de auditoría</h3>
              <div className="audit">
                {audit.map((a) => <div key={a.id} className="small"><span className="muted">{fmtDate(a.at)}</span> {a.action} <span className="muted">{a.detail}</span></div>)}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
