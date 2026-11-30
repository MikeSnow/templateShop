// Pasarela de pagos intercambiable.
//
// - 'stripe-demo': simula Stripe Checkout en modo test (sin servidor). NO procesa
//   tarjetas reales ni las envía a ningún sitio.
// - 'stripe': producción. El navegador pide a una Edge Function (servidor) que cree
//   una Checkout Session y redirige a la página alojada de Stripe. Los datos de
//   tarjeta NUNCA pasan por nuestra web (PCI SAQ-A). El pedido se marca como pagado
//   únicamente desde el webhook firmado de Stripe. Ver supabase/functions/.
import type { Order } from '../core/types';

export interface PaymentProvider {
  id: 'stripe-demo' | 'stripe';
  label: string;
  testMode: boolean;
  /** Devuelve la ruta/URL a la que hay que llevar al cliente para pagar */
  begin(order: Order): Promise<{ redirect: string; external: boolean }>;
}

const stripeDemo: PaymentProvider = {
  id: 'stripe-demo',
  label: 'Tarjeta (Stripe · modo pruebas)',
  testMode: true,
  async begin(order) {
    return { redirect: `/pago/${order.id}`, external: false };
  },
};

const stripeLive: PaymentProvider = {
  id: 'stripe',
  label: 'Tarjeta (Stripe)',
  testMode: false,
  async begin(order) {
    const endpoint = import.meta.env.VITE_CHECKOUT_ENDPOINT;
    if (!endpoint) throw new Error('VITE_CHECKOUT_ENDPOINT no configurado');
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      // Solo enviamos el id: el servidor recalcula importes desde la base de datos
      body: JSON.stringify({ orderId: order.id }),
    });
    if (!res.ok) throw new Error('No se pudo iniciar el pago');
    const { url } = (await res.json()) as { url: string };
    if (!/^https:\/\/checkout\.stripe\.com\//.test(url)) throw new Error('URL de pago no válida');
    return { redirect: url, external: true };
  },
};

export const payments: PaymentProvider = import.meta.env.VITE_PAYMENTS === 'stripe' ? stripeLive : stripeDemo;

/** Tarjetas de prueba oficiales de Stripe (modo test) */
export const TEST_CARDS = {
  ok: '4242424242424242',
  declined: '4000000000000002',
  insufficient: '4000000000009995',
};
