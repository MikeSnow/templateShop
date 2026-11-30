# Seguridad

## Prototipo (backend local)
En la demo, el "servidor" se simula dentro del navegador. Aunque la lógica está escrita como en un
servidor real, **no es una frontera de seguridad**: cualquiera puede modificar su propia copia local.
No hay riesgo para terceros porque cada navegador tiene sus propios datos, pero **no se debe usar
en producción con clientes reales**.

Medidas que ya incluye y que se mantienen al pasar a producción:

| Medida | Dónde |
|---|---|
| Contraseñas con PBKDF2-SHA256 (310.000 iteraciones) y sal aleatoria; comparación en tiempo constante | `src/core/crypto.ts` |
| Política de contraseñas (mín. 10, letras y números) | `src/core/validate.ts` |
| Bloqueo temporal tras 5 intentos fallidos; mensajes de error genéricos; tiempo de respuesta igualado | `LocalBackend.auth.login` |
| Tokens de sesión aleatorios de 256 bits, guardados como hash SHA-256, caducidad de 12 h, invalidación al cambiar la contraseña | `LocalBackend` |
| Autorización por rol en **cada** operación del backend (no solo ocultando botones) | `requireUser/Staff/Admin` |
| Validación y límites de todos los campos en el backend; precios siempre tomados del catálogo | `validateProductInput`, `checkout` |
| Datos internos (coste, ubicación) ocultos a clientes | `sanitizeProduct` |
| Content Security Policy estricta (sin scripts inline ni de terceros, salvo el motor OCR) | `vite.config.ts` |
| Sin `dangerouslySetInnerHTML`: React escapa todo el contenido | UI |
| Sin redirecciones abiertas en `?next=` | `pages/auth.tsx` |
| Imágenes re-codificadas en canvas (elimina EXIF/GPS) y solo `data:image` o `https:` | `core/image.ts`, `validate.imageUrl` |
| Exportación CSV protegida contra inyección de fórmulas | `plugins/exportCsv.tsx` |
| Registro de auditoría de acciones sensibles | `audit` |
| Pagos: el cliente nunca introduce la tarjeta en nuestra web (Stripe Checkout alojado) | `payments/` |
| `npm audit` en cada despliegue | `.github/workflows/deploy.yml` |

## Producción (Supabase + Stripe)
- **Row Level Security** en todas las tablas (`supabase/schema.sql`): el cliente solo ve sus pedidos y peticiones; solo el personal ve costes, movimientos y clientes.
- El stock **no se puede actualizar directamente**: `revoke update (stock)`, solo la función `adjust_stock()` con bloqueo de fila.
- Los pedidos se marcan como pagados **solo** en el webhook con firma de Stripe verificada, de forma idempotente.
- Las claves secretas (Stripe, service role, tokens de redes sociales) viven solo en el servidor.
- Recomendado: verificación de email, MFA para administradores, CAPTCHA en el registro (Supabase lo soporta), cabeceras HTTP `frame-ancestors 'none'` y HSTS en el hosting, y copias de seguridad automáticas.
- RGPD: política de privacidad, consentimiento en el registro (incluido), y derecho de supresión.
