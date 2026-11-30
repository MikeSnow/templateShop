// Edge Function (Deno): webhook de Stripe. ÚNICO lugar donde un pedido pasa a "pagado".
// - Verifica la firma del webhook (sin firma válida -> 400).
// - Idempotente: si el pedido ya no está pendiente, no hace nada.
// - Descuenta stock con adjust_stock(); lo que falte queda "bajo pedido" y avisa al personal.
// Secretos: supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=whsec_...
import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!);
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  const sig = req.headers.get('stripe-signature');
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, sig!, Deno.env.get('STRIPE_WEBHOOK_SECRET')!);
  } catch {
    return new Response('Firma no válida', { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.order_id;
    if (!orderId || session.payment_status !== 'paid') return new Response('ok');

    // Bloqueo optimista: solo un webhook puede pasar el pedido de pendiente a pagado
    const { data: order } = await admin.from('orders')
      .update({ status: 'pagado', payment_ref: session.payment_intent as string, updated_at: new Date().toISOString() })
      .eq('id', orderId).eq('status', 'pendiente_pago')
      .select('id, number, total, customer_name, order_items(product_id, qty)').single();
    if (!order) return new Response('ok'); // ya procesado

    if (session.amount_total !== order.total) {
      await admin.from('audit_log').insert({ action: 'payment.amount_mismatch', detail: `${order.number}: ${session.amount_total} != ${order.total}` });
    }

    let backordered = false;
    for (const item of order.order_items as { product_id: string; qty: number }[]) {
      const { data: p } = await admin.from('products').select('stock').eq('id', item.product_id).single();
      const take = Math.min(item.qty, p?.stock ?? 0);
      if (take > 0) await admin.rpc('adjust_stock', { p_product: item.product_id, p_delta: -take, p_type: 'venta_online', p_note: `Pedido #${order.number}`, p_order: order.id });
      if (item.qty - take > 0) {
        backordered = true;
        await admin.from('order_items').update({ backordered: item.qty - take }).eq('order_id', order.id).eq('product_id', item.product_id);
      }
    }
    await admin.from('orders').update({ stock_committed: true, status: backordered ? 'esperando_stock' : 'pagado' }).eq('id', order.id);
    await admin.from('order_history').insert({ order_id: order.id, status: 'pagado', by_name: 'Stripe', note: session.payment_intent as string });
    await admin.from('notifications').insert({ audience: 'staff', kind: 'nuevo_pedido', title: `Nuevo pedido #${order.number}`, body: `${order.customer_name}${backordered ? ' · ⚠ con artículos sin stock' : ''}`, link: `/admin/pedidos/${order.id}` });
  }
  return new Response('ok');
});
