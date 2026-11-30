import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { backend } from '../backend';
import { shopConfig } from '../config/shop.config';
import { fmtMoney } from '../core/format';
import type { Product, ShippingMethod } from '../core/types';
import { Empty, ProductImage } from '../components/ui';
import { payments, TEST_CARDS } from '../payments';
import { useAuth } from '../state/auth';
import { useCart } from '../state/cart';
import { toast } from '../state/toast';
import { useAction, useAsync } from '../state/useAsync';

function useCartProducts() {
  const { lines } = useCart();
  const key = lines.map((l) => l.productId).join(',');
  const { data = [] } = useAsync(async () => {
    const ps = await Promise.all(lines.map((l) => backend.products.get(l.productId)));
    return ps.filter((p): p is Product => !!p);
  }, [key]);
  const rows = lines.flatMap((l) => {
    const p = data.find((x) => x.id === l.productId);
    return p ? [{ product: p, qty: l.qty }] : [];
  });
  const subtotal = rows.reduce((s, r) => s + r.product.price * r.qty, 0);
  return { rows, subtotal };
}

export function CartPage() {
  const cart = useCart();
  const { rows, subtotal } = useCartProducts();
  if (cart.lines.length === 0) return <div className="page"><h1>Carrito</h1><Empty>Tu carrito está vacío. <Link to="/catalogo">Ir al catálogo</Link></Empty></div>;
  return (
    <div className="page narrow">
      <h1>Carrito</h1>
      <div className="card">
        {rows.map(({ product, qty }) => (
          <div key={product.id} className="cart-row">
            <ProductImage product={product} className="thumb" />
            <div className="grow">
              <Link to={`/producto/${product.id}`}>{product.name}</Link>
              <div className="muted small">{fmtMoney(product.price)} / ud.</div>
              {qty > product.stock && <div className="warn-text small">{qty - Math.max(0, product.stock)} ud. bajo pedido</div>}
            </div>
            <input className="qty" type="number" min={1} max={99} value={qty} onChange={(e) => cart.setQty(product.id, Number(e.target.value) || 1)} aria-label="Cantidad" />
            <strong>{fmtMoney(product.price * qty)}</strong>
            <button className="btn-icon" onClick={() => cart.remove(product.id)} aria-label="Quitar">✕</button>
          </div>
        ))}
        <div className="row between mt">
          <span>Subtotal</span>
          <strong>{fmtMoney(subtotal)}</strong>
        </div>
      </div>
      <div className="row end gap mt">
        <button className="btn" onClick={cart.clear}>Vaciar</button>
        <Link className="btn btn-accent" to="/checkout">Tramitar pedido</Link>
      </div>
    </div>
  );
}

export function CheckoutPage() {
  const { user } = useAuth();
  const cart = useCart();
  const nav = useNavigate();
  const { rows, subtotal } = useCartProducts();
  const [shipping, setShipping] = useState<ShippingMethod>('recogida');
  const [pay, setPay] = useState<'stripe' | 'pago_recogida'>('stripe');
  const [address, setAddress] = useState(user?.address ?? '');
  const [notes, setNotes] = useState('');
  const { busy, run } = useAction();
  const shippingCost = shipping === 'envio' && subtotal < shopConfig.shipping.freeFrom ? shopConfig.shipping.flatCost : 0;

  if (cart.lines.length === 0) return <div className="page"><Empty>No hay nada que pagar. <Link to="/catalogo">Ir al catálogo</Link></Empty></div>;

  return (
    <div className="page narrow">
      <h1>Finalizar pedido</h1>
      <form
        className="form card"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const order = await backend.orders.checkout({ lines: cart.lines, shipping, address, notes, paymentMethod: pay });
            cart.clear();
            if (pay === 'pago_recogida') {
              toast.ok(`Pedido #${order.number} reservado. Paga al recogerlo en tienda.`);
              nav('/cuenta');
              return;
            }
            const { redirect, external } = await payments.begin(order);
            if (external) window.location.assign(redirect);
            else nav(redirect);
          }, toast.error);
        }}
      >
        <fieldset>
          <legend>Entrega</legend>
          <label className="radio"><input type="radio" checked={shipping === 'recogida'} onChange={() => setShipping('recogida')} /> Recogida en tienda (gratis) — {shopConfig.address}</label>
          <label className="radio"><input type="radio" checked={shipping === 'envio'} onChange={() => { setShipping('envio'); setPay('stripe'); }} /> Envío a domicilio ({fmtMoney(shopConfig.shipping.flatCost)}, gratis desde {fmtMoney(shopConfig.shipping.freeFrom)})</label>
          {shipping === 'envio' && <label>Dirección completa<textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} required minLength={10} maxLength={300} /></label>}
        </fieldset>
        <fieldset>
          <legend>Pago</legend>
          <label className="radio"><input type="radio" checked={pay === 'stripe'} onChange={() => setPay('stripe')} /> {payments.label}</label>
          <label className={`radio ${shipping !== 'recogida' ? 'disabled' : ''}`}><input type="radio" disabled={shipping !== 'recogida'} checked={pay === 'pago_recogida'} onChange={() => setPay('pago_recogida')} /> Pagar al recoger en tienda</label>
        </fieldset>
        <label>Notas para la tienda (opcional)<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} /></label>
        <div className="summary">
          {rows.map((r) => <div key={r.product.id} className="row between"><span>{r.qty}× {r.product.name}</span><span>{fmtMoney(r.qty * r.product.price)}</span></div>)}
          <div className="row between"><span>Envío</span><span>{fmtMoney(shippingCost)}</span></div>
          <div className="row between total"><span>Total (IVA incl.)</span><strong>{fmtMoney(subtotal + shippingCost)}</strong></div>
        </div>
        <button className="btn btn-accent" disabled={busy}>{pay === 'stripe' ? 'Ir al pago' : 'Confirmar reserva'}</button>
      </form>
    </div>
  );
}

/** Simulación de Stripe Checkout (modo pruebas). No se envía ningún dato a ningún servidor. */
export function DemoPaymentPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { data: order } = useAsync(() => backend.orders.get(id), [id]);
  const [card, setCard] = useState(TEST_CARDS.ok);
  const { busy, run } = useAction();

  if (!order) return <div className="page muted">Cargando pedido…</div>;
  if (order.status !== 'pendiente_pago') return <div className="page"><h2>Este pedido ya no está pendiente de pago.</h2><Link to="/cuenta">Ver mis pedidos</Link></div>;

  return (
    <div className="page narrow">
      <div className="card pay-card">
        <div className="test-pill">MODO PRUEBAS</div>
        <h2>Pago del pedido #{order.number}</h2>
        <div className="price big">{fmtMoney(order.total)}</div>
        <p className="muted small">
          Simulación de la pasarela (Stripe Checkout en modo test). En producción se redirige a la página segura de Stripe y nuestra web nunca ve la tarjeta.
          Solo se aceptan las tarjetas de prueba oficiales: <code>4242 4242 4242 4242</code> (aprobada) o <code>4000 0000 0000 0002</code> (rechazada).
        </p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await new Promise((r) => setTimeout(r, 900));
              const digits = card.replace(/\D/g, '');
              if (!Object.values(TEST_CARDS).includes(digits)) throw new Error('En modo pruebas solo se admiten tarjetas de prueba de Stripe.');
              if (digits === TEST_CARDS.declined) throw new Error('Tarjeta rechazada (simulación).');
              if (digits === TEST_CARDS.insufficient) throw new Error('Fondos insuficientes (simulación).');
              const ref = `pi_test_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
              const paid = await backend.orders.confirmPayment(order.id, ref);
              toast.ok(paid.status === 'esperando_stock' ? 'Pago correcto. Algunos artículos están bajo pedido: te avisaremos.' : '¡Pago correcto! Gracias por tu compra.');
              nav('/cuenta');
            }, toast.error);
          }}
        >
          <label>Tarjeta de prueba
            <select value={card} onChange={(e) => setCard(e.target.value)}>
              <option value={TEST_CARDS.ok}>4242 4242 4242 4242 — aprobada</option>
              <option value={TEST_CARDS.declined}>4000 0000 0000 0002 — rechazada</option>
              <option value={TEST_CARDS.insufficient}>4000 0000 0000 9995 — sin fondos</option>
            </select>
          </label>
          <button className="btn btn-accent" disabled={busy}>{busy ? 'Procesando…' : `Pagar ${fmtMoney(order.total)}`}</button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => run(async () => {
              await backend.orders.cancel(order.id, 'Pago cancelado por el cliente');
              toast.info('Pedido cancelado');
              nav('/cuenta');
            }, toast.error)}
          >
            Cancelar pedido
          </button>
        </form>
      </div>
    </div>
  );
}
