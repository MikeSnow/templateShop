// Edge Function (Deno): crea una sesión de Stripe Checkout para un pedido.
// - El importe se recalcula en el SERVIDOR desde la base de datos (nunca se confía en el navegador).
// - La clave secreta de Stripe vive solo en las variables de entorno del servidor.
// Despliegue: supabase functions deploy create-checkout
// Secretos:   supabase secrets set STRIPE_SECRET_KEY=sk_test_... SITE_URL=https://usuario.github.io/templateShop
import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!);
const SITE_URL = Deno.env.get('SITE_URL')!;
const cors = {
  'Access-Control-Allow-Origin': new URL(SITE_URL).origin, // solo nuestro dominio
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });

  // Cliente con el JWT del usuario: RLS garantiza que solo ve SUS pedidos
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { orderId } = await req.json().catch(() => ({}));
  if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/.test(orderId)) return new Response('Bad request', { status: 400, headers: cors });

  const { data: order } = await supabase.from('orders').select('id, number, total, status, customer_email, order_items(name, price, qty), shipping_cost').eq('id', orderId).single();
  if (!order || order.status !== 'pendiente_pago') return new Response('Pedido no válido', { status: 400, headers: cors });

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: order.customer_email ?? undefined,
    client_reference_id: order.id,
    metadata: { order_id: order.id },
    line_items: [
      ...order.order_items.map((i: { name: string; price: number; qty: number }) => ({
        quantity: i.qty,
        price_data: { currency: 'eur', unit_amount: i.price, product_data: { name: i.name } },
      })),
      ...(order.shipping_cost > 0 ? [{ quantity: 1, price_data: { currency: 'eur', unit_amount: order.shipping_cost, product_data: { name: 'Envío' } } }] : []),
    ],
    success_url: `${SITE_URL}/#/cuenta?pago=ok`,
    cancel_url: `${SITE_URL}/#/cuenta?pago=cancelado`,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
  }, { idempotencyKey: `checkout-${order.id}` });

  return new Response(JSON.stringify({ url: session.url }), { headers: { ...cors, 'Content-Type': 'application/json' } });
});
