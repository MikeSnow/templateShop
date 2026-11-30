# Crear un plugin

Un plugin es un objeto `ShopPlugin` (`src/core/plugins.tsx`):

```ts
import type { ShopPlugin } from '../core/plugins';

export const miPlugin: ShopPlugin = {
  id: 'mi-plugin',
  name: 'Mi plugin',
  icon: '✨',
  version: '0.1.0',
  description: 'Qué hace',
  defaultEnabled: false,

  // Páginas nuevas en el panel: /admin/p/<path>
  adminPages: [{ path: 'mi-pagina', label: 'Mi página', icon: '✨', Component: MiPagina }],

  // Botones en la ficha de producto
  productActions: [{ id: 'accion', label: 'Hacer algo', run: (product, ctx) => ctx.toast.ok(product.name) }],

  // Tarjetas en el panel principal
  dashboardWidgets: [{ id: 'widget', Component: MiWidget }],

  // Lógica de fondo: suscribirse a eventos del núcleo
  setup(ctx) {
    const off = ctx.events.on('order.paid', ({ order }) => { /* ... */ });
    return () => off(); // limpieza al desactivar
  },
};
```

Después añádelo a `src/plugins/index.ts`.

## Eventos disponibles
`product.created`, `product.updated`, `stock.changed`, `order.created`, `order.paid`, `order.status`, `request.created`.

## Datos
Usa `ctx.backend.settings.get/set` para guardar la configuración del plugin (clave con el prefijo de tu plugin).

## Ideas de plugins futuros
- Publicación directa en Instagram/Facebook (Meta Graph API) desde una Edge Function.
- Facturación (Verifactu / TicketBAI) para España.
- Eventos y torneos de la tienda con inscripción y pago.
- Programa de puntos / fidelización.
- Sincronización con distribuidores (pedidos a proveedor).
- Precios de cartas sueltas (Cardmarket).
- Avisos a clientes por email o WhatsApp cuando llega su pedido.
