// Validación de entradas. Se aplica en la capa backend (no solo en formularios)
// para que ninguna ruta pueda saltársela.

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class AuthError extends Error {
  constructor(message = 'No autorizado') {
    super(message);
    this.name = 'AuthError';
  }
}

export function str(value: unknown, field: string, opts: { min?: number; max?: number; optional?: boolean } = {}): string {
  const { min = 1, max = 500, optional = false } = opts;
  if (value === undefined || value === null || value === '') {
    if (optional) return '';
    throw new ValidationError(`El campo "${field}" es obligatorio`);
  }
  if (typeof value !== 'string') throw new ValidationError(`"${field}" no es válido`);
  // eliminamos caracteres de control (excepto saltos de línea y tabuladores)
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!optional && v.length < min) throw new ValidationError(`"${field}" debe tener al menos ${min} caracteres`);
  if (v.length > max) throw new ValidationError(`"${field}" no puede superar ${max} caracteres`);
  return v;
}

export function int(value: unknown, field: string, opts: { min?: number; max?: number } = {}): number {
  const { min = 0, max = 1_000_000 } = opts;
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n)) throw new ValidationError(`"${field}" debe ser un número entero`);
  if (n < min || n > max) throw new ValidationError(`"${field}" debe estar entre ${min} y ${max}`);
  return n;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function email(value: unknown): string {
  const v = str(value, 'email', { max: 254 }).toLowerCase();
  if (!EMAIL_RE.test(v)) throw new ValidationError('El email no es válido');
  return v;
}

/** Política de contraseñas: mín. 10 caracteres, con letras y números. */
export function password(value: unknown): string {
  if (typeof value !== 'string') throw new ValidationError('Contraseña no válida');
  if (value.length < 10) throw new ValidationError('La contraseña debe tener al menos 10 caracteres');
  if (value.length > 128) throw new ValidationError('La contraseña es demasiado larga');
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) throw new ValidationError('La contraseña debe contener letras y números');
  return value;
}

/** Códigos de barras: EAN-8, UPC-A, EAN-13, EAN-14 o códigos internos alfanuméricos */
export function barcode(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const v = str(value, 'código de barras', { max: 48 }).replace(/\s/g, '');
  if (!/^[A-Za-z0-9\-_.]+$/.test(v)) throw new ValidationError('Código de barras con caracteres no válidos');
  return v;
}

/** Solo se aceptan imágenes en data URL (generadas por la app) o URLs https */
export function imageUrl(value: unknown): string {
  if (typeof value !== 'string') throw new ValidationError('Imagen no válida');
  if (value.startsWith('data:image/jpeg;base64,') || value.startsWith('data:image/png;base64,') || value.startsWith('data:image/webp;base64,') || value.startsWith('data:image/svg+xml')) {
    if (value.length > 3_000_000) throw new ValidationError('Imagen demasiado grande');
    return value;
  }
  if (/^https:\/\/[^\s"'<>]+$/.test(value)) return value;
  throw new ValidationError('Formato de imagen no permitido');
}

/** Comprueba el dígito de control de un EAN-8/12/13 */
export function isValidEan(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}
