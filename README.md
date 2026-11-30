# 🛡️ Plantilla de tienda online + gestión de stock (wargames y juegos de mesa)

Prototipo de tienda online **con tienda física**: catálogo, clientes, carrito, pagos (Stripe en modo test), pedidos, peticiones de clientes, TPV de mostrador y **gestión de stock con lector de códigos de barras y cámara**. Está pensada como **plantilla** para montar más tiendas cambiando un solo archivo de configuración.

> **Estado: prototipo.** En la demo publicada en GitHub Pages los datos se guardan **solo en tu navegador** (IndexedDB). El primer visitante crea la cuenta de administrador de *su* copia local. Ver [Paso a producción](#paso-a-producción).

## Funcionalidades

### Tienda (clientes)
- Catálogo con filtros por categoría, sistema de juego (40K, Age of Sigmar, Bolt Action…) y stock.
- Registro e inicio de sesión de clientes (contraseñas con PBKDF2, bloqueo por intentos fallidos).
- Carrito, checkout con **recogida en tienda** o **envío**, pago con **Stripe (modo test)** o **pago al recoger**.
- **Compra bajo pedido**: si no hay stock y el producto lo permite, el pedido queda "esperando stock".
- **Peticiones**: el cliente pide algo que la tienda no tiene; se le avisa cuando esté disponible.
- Área de cliente: pedidos, peticiones, datos y cambio de contraseña.

### Gestión (personal)
- **Escanear stock** con pistola USB/Bluetooth (funciona como teclado) o con **cámara de PC/móvil**. Modos: entrada, salida, consulta y **recuento de inventario**.
- **Aviso al recibir mercancía**: si el artículo escaneado tiene **pedidos o peticiones pendientes**, salta un aviso destacado con los clientes y un botón para **reservar el stock** para esos pedidos.
- **Alta de producto asistida (gratis, sin IA de pago)**:
  1. código de barras (pistola, cámara o leído de una foto),
  2. búsqueda en bases públicas EAN (Open Products Facts, UPCitemdb),
  3. **OCR en el propio dispositivo** (Tesseract.js) de la foto de la caja → nombre, sistema, categoría y fabricante,
  4. **catálogo que aprende**: los prefijos de código de barras ya usados sugieren fabricante y categoría.
- Alta, edición, **baja** (conserva el historial; con motivo: descatalogado, pérdida, rotura…), reactivación y borrado.
- **TPV de mostrador**: escanear, cobrar en efectivo (con cálculo del cambio) o con tarjeta, ticket imprimible; descuenta stock al momento y registra **descuadres**.
- Pedidos: estados, asignación de stock a pedidos pendientes, cancelación con devolución de stock, albarán imprimible.
- Movimientos de stock auditados, avisos de stock bajo, panel con indicadores, usuarios y roles (admin / dependiente / cliente), copia de seguridad, registro de auditoría.

### Plugins
Sistema de plugins activables desde *Gestión → Plugins* (ver [docs/PLUGINS.md](docs/PLUGINS.md)):
- 📣 **Redes sociales (beta)**: borradores automáticos de publicaciones con las novedades y reposiciones, para compartir desde el móvil.
- 🚚 **Lista de reposición** por proveedor (stock mínimo + pedidos + peticiones).
- ⬇ **Exportar CSV** (inventario, pedidos y movimientos), protegido contra inyección de fórmulas.

## Puesta en marcha

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # genera dist/
```

En el primer arranque se abre el **asistente** para crear el administrador y, si quieres, cargar el catálogo de demostración.

**Pagos de prueba**: `4242 4242 4242 4242` (aprobada), `4000 0000 0000 0002` (rechazada).

## Crear otra tienda con la plantilla
Edita **`src/config/shop.config.ts`**: nombre, colores, envío, categorías, sistemas de juego y palabras clave del OCR. Ajusta también `public/manifest.webmanifest` y `capacitor.config.ts`.

## Arquitectura
Ver [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). En resumen:

```
UI (React) ──► ShopBackend (interfaz) ──► LocalBackend (IndexedDB)  ← prototipo
                                     └──► SupabaseBackend          ← producción (RLS + Edge Functions)
           ──► PaymentProvider ──► stripe-demo | stripe (Checkout + webhook)
           ──► Bus de eventos ──► Plugins
```

## Seguridad
Ver [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

## App Android (APK)
Ver [docs/APK.md](docs/APK.md). Es la misma aplicación empaquetada con Capacitor.

## Paso a producción
1. Crear un proyecto en Supabase y ejecutar `supabase/schema.sql`.
2. Implementar `SupabaseBackend` (misma interfaz que `LocalBackend`, en `src/backend/`).
3. Desplegar `supabase/functions/create-checkout` y `stripe-webhook` con las claves de Stripe.
4. Compilar con `VITE_BACKEND=supabase VITE_PAYMENTS=stripe VITE_CHECKOUT_ENDPOINT=...`.
