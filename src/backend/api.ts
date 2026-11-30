// Contrato del backend. La UI SOLO habla con esta interfaz.
// - LocalBackend (IndexedDB) -> prototipo/demo sin servidor.
// - SupabaseBackend (pendiente) -> producción, mismo contrato; la seguridad
//   real la aplican las políticas RLS de supabase/schema.sql.
import type {
  AppNotification,
  AuditEntry,
  CartLine,
  CustomerRequest,
  MovementType,
  Order,
  OrderStatus,
  PaymentMethod,
  PendingDemand,
  Product,
  ProductInput,
  RequestStatus,
  Role,
  ShippingMethod,
  StockMovement,
  User,
} from '../core/types';

export interface ProductQuery {
  q?: string;
  category?: string;
  gameSystem?: string;
  includeInactive?: boolean;
  onlyLowStock?: boolean;
  inStockOnly?: boolean;
}

export interface StockChangeResult {
  product: Product;
  movement: StockMovement;
  /** Pedidos/peticiones pendientes de este producto (para avisar al dependiente) */
  demand: PendingDemand;
}

export interface CheckoutInput {
  lines: CartLine[];
  shipping: ShippingMethod;
  address?: string;
  notes?: string;
  paymentMethod: Extract<PaymentMethod, 'stripe' | 'pago_recogida'>;
}

export interface PosSaleInput {
  lines: CartLine[];
  paymentMethod: Extract<PaymentMethod, 'efectivo' | 'tarjeta_tpv'>;
  customerName?: string;
}

export interface DashboardStats {
  products: number;
  activeProducts: number;
  units: number;
  stockValue: number;
  lowStock: number;
  outOfStock: number;
  pendingOrders: number;
  waitingStockOrders: number;
  openRequests: number;
  salesToday: number;
  salesMonth: number;
}

export interface ShopBackend {
  readonly kind: 'local' | 'supabase';

  auth: {
    needsSetup(): Promise<boolean>;
    setupAdmin(input: { name: string; email: string; password: string }): Promise<User>;
    register(input: { name: string; email: string; password: string }): Promise<User>;
    login(email: string, password: string): Promise<User>;
    logout(): Promise<void>;
    currentUser(): Promise<User | null>;
    updateProfile(patch: { name?: string; phone?: string; address?: string }): Promise<User>;
    changePassword(current: string, next: string): Promise<void>;
    listUsers(): Promise<User[]>;
    setRole(userId: string, role: Role): Promise<User>;
  };

  products: {
    list(query?: ProductQuery): Promise<Product[]>;
    get(id: string): Promise<Product | null>;
    findByBarcode(code: string): Promise<Product | null>;
    create(input: ProductInput): Promise<Product>;
    update(id: string, patch: Partial<ProductInput>): Promise<Product>;
    /** Baja: deja de venderse pero conserva historial. Stock a 0 si se indica. */
    deactivate(id: string, reason: string, zeroStock: boolean): Promise<Product>;
    reactivate(id: string): Promise<Product>;
    /** Borrado definitivo: solo si no tiene pedidos asociados */
    remove(id: string): Promise<void>;
    /** Sugiere fabricante a partir del prefijo GS1 aprendido de altas anteriores */
    suggestFromBarcode(code: string): Promise<{ publisher?: string; category?: string; gameSystem?: string } | null>;
  };

  inventory: {
    adjust(productId: string, delta: number, type: MovementType, note?: string): Promise<StockChangeResult>;
    /** Recuento físico: fija el stock al valor contado */
    setCount(productId: string, counted: number, note?: string): Promise<StockChangeResult>;
    movements(productId?: string, limit?: number): Promise<StockMovement[]>;
    pendingDemand(productId: string): Promise<PendingDemand>;
    /** Asigna stock disponible a los pedidos que lo esperaban (por orden de antigüedad) */
    allocateBackorders(productId: string): Promise<{ allocated: number; ordersUpdated: number[] }>;
  };

  orders: {
    checkout(input: CheckoutInput): Promise<Order>;
    confirmPayment(orderId: string, paymentRef: string): Promise<Order>;
    posSale(input: PosSaleInput): Promise<Order>;
    list(filter?: { status?: OrderStatus; mine?: boolean }): Promise<Order[]>;
    get(id: string): Promise<Order | null>;
    setStatus(id: string, status: OrderStatus, note?: string): Promise<Order>;
    cancel(id: string, reason: string): Promise<Order>;
  };

  requests: {
    create(input: { text: string; qty: number; productId?: string }): Promise<CustomerRequest>;
    list(filter?: { mine?: boolean; status?: RequestStatus }): Promise<CustomerRequest[]>;
    update(id: string, patch: { status?: RequestStatus; adminNote?: string; productId?: string | null }): Promise<CustomerRequest>;
  };

  notifications: {
    list(): Promise<AppNotification[]>;
    unreadCount(): Promise<number>;
    markRead(id: string | 'all'): Promise<void>;
  };

  admin: {
    stats(): Promise<DashboardStats>;
    audit(limit?: number): Promise<AuditEntry[]>;
    exportAll(): Promise<string>;
    importAll(json: string): Promise<void>;
    seedDemo(): Promise<void>;
    resetAll(): Promise<void>;
  };

  settings: {
    get<T>(key: string, fallback: T): Promise<T>;
    set<T>(key: string, value: T): Promise<void>;
  };
}
