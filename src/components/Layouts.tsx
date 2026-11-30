import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { backend } from '../backend';
import { shopConfig } from '../config/shop.config';
import { events } from '../core/events';
import { fmtDate } from '../core/format';
import { usePlugins } from '../core/plugins';
import type { AppNotification } from '../core/types';
import { useAuth } from '../state/auth';
import { useCart } from '../state/cart';
import { Modal } from './Modal';

function DemoBanner() {
  if (backend.kind !== 'local') return null;
  return <div className="demo-banner">Prototipo: los datos se guardan solo en este navegador · Pagos en modo prueba</div>;
}

export function NotificationBell() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [list, setList] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    const load = () => backend.notifications.list().then(setList);
    load();
    const off1 = events.on('notifications.changed', load);
    const off2 = events.on('data.changed', load);
    const id = setInterval(load, 30000);
    return () => {
      off1();
      off2();
      clearInterval(id);
    };
  }, [user]);

  if (!user) return null;
  const unread = list.filter((n) => !n.read).length;
  return (
    <>
      <button className="btn-icon bell" onClick={() => setOpen(true)} aria-label={`Avisos (${unread} sin leer)`}>
        🔔{unread > 0 && <span className="count">{unread}</span>}
      </button>
      {open && (
        <Modal title="Avisos" onClose={() => setOpen(false)}>
          <div className="row end mb">
            <button className="btn btn-sm" onClick={() => backend.notifications.markRead('all')}>Marcar todo como leído</button>
          </div>
          {list.length === 0 && <p className="muted">No hay avisos.</p>}
          <ul className="notif-list">
            {list.map((n) => (
              <li key={n.id} className={`notif notif-${n.kind} ${n.read ? 'read' : ''}`}>
                <button
                  className="notif-btn"
                  onClick={async () => {
                    await backend.notifications.markRead(n.id);
                    if (n.link) {
                      setOpen(false);
                      nav(n.link);
                    }
                  }}
                >
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                  <small className="muted">{fmtDate(n.createdAt)}</small>
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

export function StoreLayout() {
  const { user, isStaff, logout } = useAuth();
  const { count } = useCart();
  const nav = useNavigate();
  const loc = useLocation();
  const [params] = useSearchParams();
  const urlQ = loc.pathname === '/catalogo' ? params.get('q') ?? '' : '';
  const [q, setQ] = useState(urlQ);
  useEffect(() => setQ(urlQ), [urlQ]);
  return (
    <>
      <DemoBanner />
      <header className="store-header">
        <Link to="/" className="brand">
          <span className="brand-mark">⚔</span>
          <span>
            <strong>{shopConfig.name}</strong>
            <small>{shopConfig.tagline}</small>
          </span>
        </Link>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            const t = q.trim();
            nav(t ? `/catalogo?q=${encodeURIComponent(t)}` : '/catalogo');
          }}
        >
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar miniaturas, juegos, pinturas…" aria-label="Buscar" />
        </form>
        <nav className="header-actions">
          <NavLink to="/catalogo">Catálogo</NavLink>
          {isStaff && <NavLink to="/admin" className="admin-link">Gestión</NavLink>}
          {user ? (
            <>
              <NotificationBell />
              <NavLink to="/cuenta">👤 {user.name.split(' ')[0]}</NavLink>
              <button className="btn-link" onClick={() => logout().then(() => nav('/'))}>Salir</button>
            </>
          ) : (
            <NavLink to="/login">Entrar</NavLink>
          )}
          <NavLink to="/carrito" className="cart-link">🛒 <span className="count">{count}</span></NavLink>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="store-footer">
        <div>
          <strong>{shopConfig.name}</strong> · {shopConfig.address} · {shopConfig.contactEmail}
        </div>
        <div className="muted small">Envío gratis desde {(shopConfig.shipping.freeFrom / 100).toFixed(0)} € · Recogida en tienda gratuita</div>
      </footer>
    </>
  );
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const { enabled } = usePlugins();
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const pluginPages = enabled.flatMap((p) => p.adminPages ?? []);
  const close = () => setMenu(false);
  return (
    <>
      <DemoBanner />
      <div className="admin">
        <aside className={`sidebar ${menu ? 'open' : ''}`}>
          <Link to="/admin" className="brand small" onClick={close}>
            <span className="brand-mark">⚔</span>
            <strong>Gestión</strong>
          </Link>
          <nav onClick={close}>
            <NavLink end to="/admin">📊 Panel</NavLink>
            <NavLink to="/admin/escanear">▥ Escanear stock</NavLink>
            <NavLink to="/admin/tpv">🧾 Venta en tienda</NavLink>
            <NavLink to="/admin/productos/nuevo">➕ Alta de producto</NavLink>
            <NavLink end to="/admin/productos">📦 Inventario</NavLink>
            <NavLink to="/admin/pedidos">🛍 Pedidos</NavLink>
            <NavLink to="/admin/peticiones">📝 Peticiones</NavLink>
            <NavLink to="/admin/movimientos">↕ Movimientos</NavLink>
            <NavLink to="/admin/usuarios">👥 Clientes y personal</NavLink>
            {pluginPages.length > 0 && <div className="nav-sep">Plugins</div>}
            {pluginPages.map((p) => (
              <NavLink key={p.path} to={`/admin/p/${p.path}`}>{p.icon} {p.label}</NavLink>
            ))}
            <div className="nav-sep">Sistema</div>
            <NavLink to="/admin/plugins">🧩 Plugins</NavLink>
            <NavLink to="/admin/ajustes">⚙ Ajustes</NavLink>
            <NavLink to="/">🏪 Ver tienda</NavLink>
          </nav>
        </aside>
        <div className="admin-main">
          <header className="admin-header">
            <button className="btn-icon menu-btn" onClick={() => setMenu((m) => !m)} aria-label="Menú">☰</button>
            <span className="muted">{shopConfig.name}</span>
            <div className="row gap center">
              <NotificationBell />
              <span className="muted small">{user?.name} · {user?.role}</span>
              <button className="btn-link" onClick={() => logout().then(() => nav('/'))}>Salir</button>
            </div>
          </header>
          <div className="admin-content">
            <Outlet />
          </div>
        </div>
      </div>
    </>
  );
}
