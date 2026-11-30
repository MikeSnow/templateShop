import { shopConfig } from '../config/shop.config';
import type { MovementType, OrderStatus, RequestStatus } from './types';

const money = new Intl.NumberFormat(shopConfig.locale, { style: 'currency', currency: shopConfig.currency });
const dateTime = new Intl.DateTimeFormat(shopConfig.locale, { dateStyle: 'short', timeStyle: 'short' });

export const fmtMoney = (cents: number) => money.format(cents / 100);
export const fmtDate = (iso: string) => dateTime.format(new Date(iso));

/** "12,50" | "12.5" -> 1250 céntimos. Devuelve NaN si no es válido. */
export function parseMoney(input: string): number {
  const clean = input.trim().replace(/\s|€/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return NaN;
  return Math.round(parseFloat(clean) * 100);
}

export const centsToInput = (cents?: number) => (cents === undefined ? '' : (cents / 100).toFixed(2).replace('.', ','));

export const orderStatusLabel: Record<OrderStatus, string> = {
  pendiente_pago: 'Pendiente de pago',
  pagado: 'Pagado',
  esperando_stock: 'Esperando stock',
  preparando: 'Preparando',
  listo_recogida: 'Listo para recoger',
  enviado: 'Enviado',
  completado: 'Completado',
  cancelado: 'Cancelado',
};

export const requestStatusLabel: Record<RequestStatus, string> = {
  abierta: 'Abierta',
  en_gestion: 'En gestión',
  disponible: 'Disponible',
  cerrada: 'Cerrada',
  rechazada: 'Rechazada',
};

export const movementLabel: Record<MovementType, string> = {
  alta: 'Alta',
  entrada: 'Entrada',
  salida: 'Salida',
  ajuste: 'Ajuste',
  venta_online: 'Venta online',
  venta_tienda: 'Venta tienda',
  devolucion: 'Devolución',
  baja: 'Baja',
  reactivacion: 'Reactivación',
};

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}
