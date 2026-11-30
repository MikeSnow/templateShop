import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backend } from '../backend';
import { fmtDate, fmtMoney, orderStatusLabel, requestStatusLabel } from '../core/format';
import { Empty } from '../components/ui';
import { useAuth } from '../state/auth';
import { toast } from '../state/toast';
import { useAction, useAsync } from '../state/useAsync';

export function AccountPage() {
  const { user, refresh } = useAuth();
  const { data: orders = [], reload } = useAsync(() => backend.orders.list({ mine: true }));
  const { data: requests = [] } = useAsync(() => backend.requests.list({ mine: true }));
  const [profile, setProfile] = useState({ name: user?.name ?? '', phone: user?.phone ?? '', address: user?.address ?? '' });
  const [pwd, setPwd] = useState({ current: '', next: '' });
  const { busy, run } = useAction();
  const nav = useNavigate();

  return (
    <div className="page">
      <h1>Mi cuenta</h1>
      <div className="cols">
        <section className="card">
          <h2>Mis pedidos</h2>
          {orders.length === 0 && <Empty>Aún no tienes pedidos.</Empty>}
          {orders.map((o) => (
            <details key={o.id} className="order-row">
              <summary>
                <strong>#{o.number}</strong> · {fmtDate(o.createdAt)} · {fmtMoney(o.total)} <span className={`badge st-${o.status}`}>{orderStatusLabel[o.status]}</span>
              </summary>
              <ul>
                {o.items.map((i) => (
                  <li key={i.productId}>{i.qty}× {i.name} — {fmtMoney(i.price * i.qty)} {i.backordered > 0 && <span className="warn-text">({i.backordered} bajo pedido)</span>}</li>
                ))}
              </ul>
              <div className="muted small">{o.shipping === 'envio' ? `Envío a: ${o.address}` : 'Recogida en tienda'}</div>
              {o.status === 'pendiente_pago' && (
                <div className="row gap mt">
                  {o.paymentMethod === 'stripe' && <button className="btn btn-accent btn-sm" onClick={() => nav(`/pago/${o.id}`)}>Pagar ahora</button>}
                  <button className="btn btn-sm" onClick={() => run(async () => { await backend.orders.cancel(o.id, 'Cancelado por el cliente'); reload(); }, toast.error)}>Cancelar</button>
                </div>
              )}
            </details>
          ))}
        </section>

        <section className="card">
          <div className="row between center">
            <h2>Mis peticiones</h2>
            <Link to="/cuenta/peticion" className="btn btn-sm">+ Nueva</Link>
          </div>
          {requests.length === 0 && <Empty>¿Buscas algo que no tenemos? Haz una petición y te avisamos cuando llegue.</Empty>}
          {requests.map((r) => (
            <div key={r.id} className="request-row">
              <div><strong>{r.qty}×</strong> {r.productName ?? r.text}</div>
              {r.productName && <div className="muted small">{r.text}</div>}
              <div className="row gap center"><span className={`badge rq-${r.status}`}>{requestStatusLabel[r.status]}</span><small className="muted">{fmtDate(r.createdAt)}</small></div>
              {r.adminNote && <div className="note">Tienda: {r.adminNote}</div>}
            </div>
          ))}
        </section>
      </div>

      <div className="cols mt">
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await backend.auth.updateProfile(profile);
              await refresh();
              toast.ok('Datos guardados');
            }, toast.error);
          }}
        >
          <h2>Mis datos</h2>
          <label>Nombre<input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
          <label>Email<input value={user?.email ?? ''} disabled /></label>
          <label>Teléfono<input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></label>
          <label>Dirección de envío<textarea rows={2} value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} /></label>
          <button className="btn" disabled={busy}>Guardar</button>
        </form>
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await backend.auth.changePassword(pwd.current, pwd.next);
              setPwd({ current: '', next: '' });
              toast.ok('Contraseña cambiada. Se han cerrado tus otras sesiones.');
            }, toast.error);
          }}
        >
          <h2>Cambiar contraseña</h2>
          <label>Actual<input type="password" autoComplete="current-password" value={pwd.current} onChange={(e) => setPwd({ ...pwd, current: e.target.value })} required /></label>
          <label>Nueva<input type="password" autoComplete="new-password" value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} required minLength={10} /></label>
          <button className="btn" disabled={busy}>Cambiar</button>
        </form>
      </div>
    </div>
  );
}

export function NewRequestPage() {
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [qty, setQty] = useState(1);
  const { busy, run } = useAction();
  return (
    <div className="page narrow">
      <form
        className="form card"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await backend.requests.create({ text, qty });
            toast.ok('Petición enviada');
            nav('/cuenta');
          }, toast.error);
        }}
      >
        <h1>Pedir algo a la tienda</h1>
        <p className="muted">Cuéntanos qué buscas (juego, expansión, miniatura, pintura…). Lo gestionamos con el distribuidor y te avisamos cuando llegue.</p>
        <label>Descripción<textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} required minLength={3} maxLength={1000} placeholder="Ej.: Kill Team – equipo Kasrkin, 2 unidades" /></label>
        <label>Cantidad<input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} /></label>
        <button className="btn btn-accent" disabled={busy}>Enviar petición</button>
      </form>
    </div>
  );
}
