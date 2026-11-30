import type { ShopBackend } from './api';
import { LocalBackend } from './local';

// Punto único de selección de backend.
// Para producción: implementar SupabaseBackend (misma interfaz) y elegirlo con
// la variable de entorno VITE_BACKEND=supabase. Ver docs/ARQUITECTURA.md.
function createBackend(): ShopBackend {
  const kind = import.meta.env.VITE_BACKEND ?? 'local';
  switch (kind) {
    case 'local':
    default:
      return new LocalBackend();
  }
}

export const backend: ShopBackend = createBackend();
export type { ShopBackend } from './api';
