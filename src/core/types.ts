// Modelo de dominio de la plantilla de tienda.
// Todos los importes se guardan en CÉNTIMOS (enteros) para evitar errores de coma flotante.

export type Role = 'admin' | 'staff' | 'customer';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  phone?: string;
  address?: string;
  createdAt: string;
}

export interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  description: string;
  category: string;
  gameSystem?: string;
  faction?: string;
  publisher?: string;
  /** Precio de venta PVP en céntimos (IVA incluido) */
  price: number;
  /** Coste de compra en céntimos (solo visible para el personal) */
  cost?: number;
  stock: number;
  /** Umbral de aviso de stock bajo */
  minStock: number;
  /** Ubicación física: estantería, almacén... */
  location?: string;
  images: string[];
  tags: string[];
  /** false = dado de baja (no aparece en la tienda pero se conserva el historial) */
  active: boolean;
  /** Permite que los clientes lo reserven/compren sin stock (bajo pedido) */
  allowBackorder: boolean;
  featured?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProductInput = Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'stock' | 'active'> & {
  stock?: number;
};

export type MovementType =
  | 'alta'
  | 'entrada'
  | 'salida'
  | 'ajuste'
  | 'venta_online'
  | 'venta_tienda'
  | 'devolucion'
  | 'baja'
  | 'reactivacion';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: MovementType;
  /** Variación con signo (+ entra, - sale) */
  delta: number;
  stockAfter: number;
  note?: string;
  orderId?: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export type OrderStatus =
  | 'pendiente_pago'
  | 'pagado'
  | 'esperando_stock'
  | 'preparando'
  | 'listo_recogida'
  | 'enviado'
  | 'completado'
  | 'cancelado';

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  qty: number;
  /** Unidades que aún no se han podido servir por falta de stock */
  backordered: number;
}

export type Channel = 'online' | 'tienda';
export type PaymentMethod = 'stripe' | 'efectivo' | 'tarjeta_tpv' | 'pago_recogida';
export type ShippingMethod = 'recogida' | 'envio';

export interface Order {
  id: string;
  number: number;
  channel: Channel;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  status: OrderStatus;
  shipping: ShippingMethod;
  address?: string;
  paymentMethod: PaymentMethod;
  paymentRef?: string;
  /** true cuando el stock ya se descontó para las unidades servidas */
  stockCommitted: boolean;
  notes?: string;
  history: { status: OrderStatus; at: string; by: string; note?: string }[];
  createdAt: string;
  updatedAt: string;
}

export type RequestStatus = 'abierta' | 'en_gestion' | 'disponible' | 'cerrada' | 'rechazada';

/** Petición de un cliente: un artículo que quiere y la tienda no tiene (o no tiene stock). */
export interface CustomerRequest {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  productId?: string;
  productName?: string;
  text: string;
  qty: number;
  status: RequestStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationKind =
  | 'pedido_esperando_stock'
  | 'peticion_con_stock'
  | 'stock_bajo'
  | 'nuevo_pedido'
  | 'nueva_peticion'
  | 'peticion_actualizada'
  | 'info';

export interface AppNotification {
  id: string;
  /** 'staff' = para todo el personal; si no, id de usuario concreto */
  audience: 'staff' | string;
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string;
  productId?: string;
  read: boolean;
  createdAt: string;
}

/** Pedidos y peticiones pendientes que afectan a un producto. Se muestra al escanear o dar entrada. */
export interface PendingDemand {
  orders: { orderId: string; number: number; customerName: string; qty: number }[];
  requests: { requestId: string; customerName: string; qty: number; text: string }[];
  totalUnits: number;
}

export interface CartLine {
  productId: string;
  qty: number;
}

export interface AuditEntry {
  id: string;
  at: string;
  userId?: string;
  action: string;
  detail?: string;
}
