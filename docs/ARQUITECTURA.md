# Arquitectura

## Capas

| Capa | Carpeta | Responsabilidad |
|---|---|---|
| Configuración | `src/config/shop.config.ts` | Lo que cambia entre tiendas |
| Dominio | `src/core/` | Tipos, validación, criptografía, eventos, plugins |
| Backend | `src/backend/` | Contrato `ShopBackend` + implementaciones |
| Pagos | `src/payments/` | `PaymentProvider` intercambiable |
| Asistente de catálogo | `src/catalog-assist/` | Código de barras (ZXing/BarcodeDetector), OCR (Tesseract), EAN, deducción por palabras clave |
| UI | `src/pages/`, `src/components/` | Tienda, cuenta de cliente y panel de gestión |
| Plugins | `src/plugins/` | Funciones opcionales |
| Servidor (producción) | `supabase/` | Esquema SQL con RLS y Edge Functions de Stripe |

## Flujo de stock

```
Escaneo / alta / TPV / pago confirmado
        │
        ▼
changeStock()  (transacción: producto + movimiento)
        │
        ├── delta > 0 → ¿pedidos "bajo pedido" o peticiones de este producto?
        │                  └─ sí → aviso al personal + banner en el escáner
        │                          └─ "Reservar stock" → allocateBackorders()
        │                                 (por orden de antigüedad; el pedido pasa a "preparando")
        └── delta < 0 → ¿cruza el stock mínimo? → aviso "stock bajo"
```

## Estados de pedido
`pendiente_pago → pagado → (esperando_stock) → preparando → listo_recogida | enviado → completado`
y `cancelado` desde cualquier estado abierto (devuelve al stock lo ya descontado).

- Online con Stripe: el stock se descuenta **al confirmarse el pago** (en producción, en el webhook).
- Pago al recoger: el stock se reserva al crear el pedido.
- TPV: se descuenta al cobrar.

## Cambiar a Supabase
`src/backend/index.ts` elige la implementación con `VITE_BACKEND`. Una `SupabaseBackend` debe implementar
`ShopBackend` usando `@supabase/supabase-js`:
- `auth.*` → Supabase Auth (email + contraseña, verificación de email, recuperación).
- `products.*` → tabla `products` / vista `products_public`; fotos al bucket `product-images`.
- `inventory.adjust` → `rpc('adjust_stock')`.
- `orders.checkout` → función RPC o Edge Function que recalcula precios en el servidor.
- `orders.confirmPayment` → **no existe en el cliente**: lo hace el webhook de Stripe.
- `notifications` → tabla + Supabase Realtime para avisos al instante.
