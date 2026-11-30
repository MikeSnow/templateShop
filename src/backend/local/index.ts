// Backend LOCAL: simula un servidor dentro del navegador usando IndexedDB.
// Mantiene la misma lógica de autorización y validación que tendría el servidor
// real, para que migrar a Supabase sea cambiar de adaptador.
//
// ⚠️ IMPORTANTE: en modo local los datos y las comprobaciones viven en el
// navegador del usuario, así que NO es una frontera de seguridad real. Sirve
// para el prototipo. En producción la seguridad la aplica el servidor (RLS).
import { shopConfig } from '../../config/shop.config';
import { hashPassword, randomToken, sha256, verifyPassword } from '../../core/crypto';
import { events } from '../../core/events';
import { normalize } from '../../core/format';
import type {
  AppNotification,
  AuditEntry,
  CustomerRequest,
  MovementType,
  NotificationKind,
  Order,
  OrderItem,
  OrderStatus,
  PendingDemand,
  Product,
  ProductInput,
  Role,
  StockMovement,
  User,
} from '../../core/types';
import * as v from '../../core/validate';
import { AuthError, ValidationError } from '../../core/validate';
import type { CheckoutInput, PosSaleInput, ShopBackend, StockChangeResult } from '../api';
import { getDb, STORES, type UserRecord } from './db';
import { demoProducts } from '../seed';

const SESSION_KEY = 'ts.session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 5 * 60 * 1000;
const ACTIVE_ORDER: OrderStatus[] = ['pendiente_pago', 'pagado', 'esperando_stock', 'preparando', 'listo_recogida', 'enviado'];

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function publicUser(u: UserRecord): User {
  const { id, email, name, role, phone, address, createdAt } = u;
  return { id, email, name, role, phone, address, createdAt };
}

const isStaff = (u: User | null) => !!u && (u.role === 'admin' || u.role === 'staff');

/** Quita datos internos (coste) a quien no es personal */
function sanitizeProduct(p: Product, staff: boolean): Product {
  if (staff) return p;
  const { cost: _cost, location: _loc, ...rest } = p;
  return rest as Product;
}

function emptyDemand(): PendingDemand {
  return { orders: [], requests: [], totalUnits: 0 };
}

export class LocalBackend implements ShopBackend {
  readonly kind = 'local' as const;

  // ------------------------------------------------------------------ helpers
  private async sessionUser(): Promise<UserRecord | null> {
    const token = localStorage.getItem(SESSION_KEY);
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
    const db = await getDb();
    const tokenHash = await sha256(token);
    const s = await db.get('sessions', tokenHash);
    if (!s || s.expiresAt < Date.now()) {
      if (s) await db.delete('sessions', tokenHash);
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return (await db.get('users', s.userId)) ?? null;
  }

  private async requireUser(): Promise<UserRecord> {
    const u = await this.sessionUser();
    if (!u) throw new AuthError('Debes iniciar sesión');
    return u;
  }

  private async requireStaff(): Promise<UserRecord> {
    const u = await this.requireUser();
    if (u.role !== 'admin' && u.role !== 'staff') throw new AuthError('Acceso restringido al personal de la tienda');
    return u;
  }

  private async requireAdmin(): Promise<UserRecord> {
    const u = await this.requireUser();
    if (u.role !== 'admin') throw new AuthError('Solo un administrador puede hacer esto');
    return u;
  }

  private async startSession(user: UserRecord): Promise<void> {
    const db = await getDb();
    const token = randomToken(32);
    await db.put('sessions', { tokenHash: await sha256(token), userId: user.id, expiresAt: Date.now() + SESSION_TTL_MS, createdAt: Date.now() });
    localStorage.setItem(SESSION_KEY, token);
  }

  private async audit(action: string, detail?: string, userId?: string) {
    const db = await getDb();
    const entry: AuditEntry = { id: uid(), at: now(), userId, action, detail };
    await db.put('audit', entry);
  }

  private async notify(audience: string, kind: NotificationKind, title: string, body: string, extra: Partial<AppNotification> = {}) {
    const db = await getDb();
    await db.put('notifications', { id: uid(), audience, kind, title, body, read: false, createdAt: now(), ...extra });
    events.emit('notifications.changed', {});
  }

  private async nextOrderNumber(): Promise<number> {
    const db = await getDb();
    const tx = db.transaction('kv', 'readwrite');
    const n = ((await tx.store.get('orderSeq')) as number | undefined) ?? 1000;
    await tx.store.put(n + 1, 'orderSeq');
    await tx.done;
    return n + 1;
  }

  /**
   * Cambio de stock atómico (producto + movimiento en la misma transacción).
   * Tras una ENTRADA comprueba si hay pedidos/peticiones esperando el artículo y avisa.
   */
  private async changeStock(
    productId: string,
    delta: number,
    type: MovementType,
    user: UserRecord,
    opts: { note?: string; orderId?: string; allowZeroDelta?: boolean } = {},
  ): Promise<StockChangeResult> {
    if (!Number.isInteger(delta)) throw new ValidationError('Cantidad no válida');
    if (delta === 0 && !opts.allowZeroDelta) throw new ValidationError('La cantidad no puede ser 0');
    const db = await getDb();
    const tx = db.transaction(['products', 'movements'], 'readwrite');
    const product = await tx.objectStore('products').get(productId);
    if (!product) throw new ValidationError('Producto no encontrado');
    const before = product.stock;
    const after = before + delta;
    if (after < 0) throw new ValidationError(`Stock insuficiente de "${product.name}" (hay ${before})`);
    product.stock = after;
    product.updatedAt = now();
    const movement: StockMovement = {
      id: uid(),
      productId,
      productName: product.name,
      type,
      delta,
      stockAfter: after,
      note: opts.note,
      orderId: opts.orderId,
      userId: user.id,
      userName: user.name,
      createdAt: now(),
    };
    await tx.objectStore('products').put(product);
    await tx.objectStore('movements').put(movement);
    await tx.done;

    events.emit('stock.changed', { product, movement });

    let demand = emptyDemand();
    if (delta > 0) {
      demand = await this.computeDemand(productId);
      if (demand.totalUnits > 0) {
        const parts: string[] = [];
        if (demand.orders.length) parts.push(`${demand.orders.length} pedido(s): ${demand.orders.map((o) => `#${o.number} (${o.customerName}, ${o.qty} ud.)`).join(', ')}`);
        if (demand.requests.length) parts.push(`${demand.requests.length} petición(es) de cliente: ${demand.requests.map((r) => `${r.customerName} (${r.qty} ud.)`).join(', ')}`);
        await this.notify('staff', demand.orders.length ? 'pedido_esperando_stock' : 'peticion_con_stock', `¡"${product.name}" está pedido!`, `Ha entrado stock (+${delta}). ${parts.join(' · ')}`, {
          link: demand.orders.length ? '/admin/pedidos?estado=esperando_stock' : '/admin/peticiones',
          productId,
        });
      }
    } else if (product.active && before > product.minStock && after <= product.minStock) {
      await this.notify('staff', 'stock_bajo', `Stock bajo: ${product.name}`, `Quedan ${after} uds. (mínimo ${product.minStock}).`, { link: `/admin/productos/${productId}`, productId });
    }
    return { product, movement, demand };
  }

  private async computeDemand(productId: string): Promise<PendingDemand> {
    const db = await getDb();
    const demand = emptyDemand();
    const orders = await db.getAll('orders');
    for (const o of orders) {
      if (!ACTIVE_ORDER.includes(o.status) || o.status === 'pendiente_pago') continue;
      for (const it of o.items) {
        if (it.productId === productId && it.backordered > 0) {
          demand.orders.push({ orderId: o.id, number: o.number, customerName: o.customerName, qty: it.backordered });
          demand.totalUnits += it.backordered;
        }
      }
    }
    const reqs = await db.getAllFromIndex('requests', 'productId', productId);
    for (const r of reqs) {
      if (r.status === 'abierta' || r.status === 'en_gestion') {
        demand.requests.push({ requestId: r.id, customerName: r.customerName, qty: r.qty, text: r.text });
        demand.totalUnits += r.qty;
      }
    }
    demand.orders.sort((a, b) => a.number - b.number);
    return demand;
  }

  private async learnBarcodePrefix(p: Product) {
    if (!p.barcode || !/^\d{12,13}$/.test(p.barcode)) return;
    const prefix = p.barcode.padStart(13, '0').slice(0, 7);
    const map = await this.settings.get<Record<string, { publisher?: string; category?: string; gameSystem?: string }>>('gs1Prefixes', {});
    map[prefix] = { publisher: p.publisher || map[prefix]?.publisher, category: p.category, gameSystem: p.gameSystem || undefined };
    const db = await getDb();
    await db.put('kv', map, 'setting:gs1Prefixes');
  }

  private validateProductInput(input: Partial<ProductInput>, partial: boolean): Partial<ProductInput> {
    const out: Partial<ProductInput> = {};
    const has = (k: keyof ProductInput) => !partial || k in input;
    if (has('name')) out.name = v.str(input.name, 'nombre', { min: 2, max: 200 });
    if (has('description')) out.description = v.str(input.description, 'descripción', { optional: true, max: 5000 });
    if (has('category')) {
      out.category = v.str(input.category, 'categoría', { max: 80 });
    }
    if (has('sku')) out.sku = v.str(input.sku, 'SKU', { optional: true, max: 64 }).toUpperCase();
    if (has('barcode')) out.barcode = v.barcode(input.barcode);
    if (has('gameSystem')) out.gameSystem = v.str(input.gameSystem, 'sistema de juego', { optional: true, max: 80 }) || undefined;
    if (has('faction')) out.faction = v.str(input.faction, 'facción', { optional: true, max: 80 }) || undefined;
    if (has('publisher')) out.publisher = v.str(input.publisher, 'editorial/fabricante', { optional: true, max: 80 }) || undefined;
    if (has('location')) out.location = v.str(input.location, 'ubicación', { optional: true, max: 80 }) || undefined;
    if (has('price')) out.price = v.int(input.price, 'precio', { min: 0, max: 10_000_000 });
    if (has('cost') && input.cost !== undefined) out.cost = v.int(input.cost, 'coste', { min: 0, max: 10_000_000 });
    if (has('minStock')) out.minStock = v.int(input.minStock ?? 0, 'stock mínimo', { min: 0, max: 100_000 });
    if (has('images')) {
      const imgs = input.images ?? [];
      if (!Array.isArray(imgs) || imgs.length > 8) throw new ValidationError('Máximo 8 imágenes');
      out.images = imgs.map(v.imageUrl);
    }
    if (has('tags')) {
      const tags = input.tags ?? [];
      if (!Array.isArray(tags) || tags.length > 20) throw new ValidationError('Máximo 20 etiquetas');
      out.tags = tags.map((t) => v.str(t, 'etiqueta', { max: 40 }));
    }
    if (has('allowBackorder')) out.allowBackorder = !!input.allowBackorder;
    if (has('featured')) out.featured = !!input.featured;
    return out;
  }

  private async loadLines(lines: { productId: string; qty: number }[]) {
    if (!Array.isArray(lines) || lines.length === 0) throw new ValidationError('El carrito está vacío');
    if (lines.length > 100) throw new ValidationError('Demasiadas líneas');
    const db = await getDb();
    const merged = new Map<string, number>();
    for (const l of lines) {
      const qty = v.int(l.qty, 'cantidad', { min: 1, max: 99 });
      merged.set(l.productId, (merged.get(l.productId) ?? 0) + qty);
    }
    const result: { product: Product; qty: number }[] = [];
    for (const [id, qty] of merged) {
      const product = await db.get('products', id);
      if (!product) throw new ValidationError('Un producto del carrito ya no existe');
      result.push({ product, qty });
    }
    return result;
  }

  /** Descuenta stock de un pedido online; lo que no haya queda "bajo pedido" */
  private async commitOrderStock(order: Order, user: UserRecord): Promise<Order> {
    for (const item of order.items) {
      const db = await getDb();
      const p = await db.get('products', item.productId);
      const available = Math.max(0, p?.stock ?? 0);
      const take = Math.min(item.qty, available);
      if (take > 0) await this.changeStock(item.productId, -take, 'venta_online', user, { orderId: order.id, note: `Pedido #${order.number}` });
      item.backordered = item.qty - take;
    }
    order.stockCommitted = true;
    return order;
  }

  private pushStatus(order: Order, status: OrderStatus, by: string, note?: string) {
    order.status = status;
    order.updatedAt = now();
    order.history.push({ status, at: order.updatedAt, by, note });
  }

  private async saveOrder(order: Order) {
    const db = await getDb();
    await db.put('orders', order);
  }

  // --------------------------------------------------------------------- auth
  auth: ShopBackend['auth'] = {
    needsSetup: async () => {
      const db = await getDb();
      const users = await db.getAll('users');
      return !users.some((u) => u.role === 'admin');
    },

    setupAdmin: async (input) => {
      if (!(await this.auth.needsSetup())) throw new AuthError('La tienda ya está configurada');
      const user = await this.createUser(input, 'admin');
      await this.startSession(user);
      await this.audit('setup', 'Administrador inicial creado', user.id);
      return publicUser(user);
    },

    register: async (input) => {
      const user = await this.createUser(input, 'customer');
      await this.startSession(user);
      await this.audit('register', user.email, user.id);
      return publicUser(user);
    },

    login: async (emailIn, password) => {
      const db = await getDb();
      const email = v.email(emailIn);
      const user = await db.getFromIndex('users', 'email', email);
      const generic = new AuthError('Email o contraseña incorrectos');
      if (!user) {
        // Igualamos el tiempo de respuesta para no revelar qué emails existen
        await hashPassword(password, 'f'.repeat(32));
        throw generic;
      }
      if (user.lockedUntil && user.lockedUntil > Date.now()) {
        const mins = Math.ceil((user.lockedUntil - Date.now()) / 60000);
        throw new AuthError(`Cuenta bloqueada temporalmente por intentos fallidos. Inténtalo en ${mins} min.`);
      }
      const ok = await verifyPassword(password, user.salt, user.passwordHash);
      if (!ok) {
        user.failedLogins += 1;
        if (user.failedLogins >= MAX_FAILED_LOGINS) {
          user.lockedUntil = Date.now() + LOCK_MS;
          user.failedLogins = 0;
          await this.audit('login.locked', email, user.id);
        }
        await db.put('users', user);
        await sleep(400);
        throw generic;
      }
      user.failedLogins = 0;
      user.lockedUntil = undefined;
      await db.put('users', user);
      await this.startSession(user);
      await this.audit('login', email, user.id);
      return publicUser(user);
    },

    logout: async () => {
      const token = localStorage.getItem(SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
      if (token) {
        const db = await getDb();
        await db.delete('sessions', await sha256(token));
      }
    },

    currentUser: async () => {
      const u = await this.sessionUser();
      return u ? publicUser(u) : null;
    },

    updateProfile: async (patch) => {
      const u = await this.requireUser();
      if (patch.name !== undefined) u.name = v.str(patch.name, 'nombre', { min: 2, max: 100 });
      if (patch.phone !== undefined) u.phone = v.str(patch.phone, 'teléfono', { optional: true, max: 30 }) || undefined;
      if (patch.address !== undefined) u.address = v.str(patch.address, 'dirección', { optional: true, max: 300 }) || undefined;
      const db = await getDb();
      await db.put('users', u);
      return publicUser(u);
    },

    changePassword: async (current, next) => {
      const u = await this.requireUser();
      if (!(await verifyPassword(current, u.salt, u.passwordHash))) throw new AuthError('La contraseña actual no es correcta');
      const h = await hashPassword(v.password(next));
      Object.assign(u, { passwordHash: h.hash, salt: h.salt, iterations: h.iterations });
      const db = await getDb();
      await db.put('users', u);
      // Invalida el resto de sesiones del usuario
      const sessions = await db.getAll('sessions');
      for (const s of sessions) if (s.userId === u.id) await db.delete('sessions', s.tokenHash);
      await this.startSession(u);
      await this.audit('password.change', undefined, u.id);
    },

    listUsers: async () => {
      await this.requireStaff();
      const db = await getDb();
      return (await db.getAll('users')).map(publicUser).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    setRole: async (userId, role) => {
      const admin = await this.requireAdmin();
      if (!['admin', 'staff', 'customer'].includes(role)) throw new ValidationError('Rol no válido');
      const db = await getDb();
      const u = await db.get('users', userId);
      if (!u) throw new ValidationError('Usuario no encontrado');
      if (u.id === admin.id && role !== 'admin') {
        const admins = (await db.getAll('users')).filter((x) => x.role === 'admin');
        if (admins.length <= 1) throw new ValidationError('No puedes quitarte el rol: eres el único administrador');
      }
      u.role = role;
      await db.put('users', u);
      await this.audit('user.role', `${u.email} -> ${role}`, admin.id);
      return publicUser(u);
    },
  };

  private async createUser(input: { name: string; email: string; password: string }, role: Role): Promise<UserRecord> {
    const db = await getDb();
    const email = v.email(input.email);
    const name = v.str(input.name, 'nombre', { min: 2, max: 100 });
    const pwd = v.password(input.password);
    if (await db.getFromIndex('users', 'email', email)) throw new ValidationError('Ya existe una cuenta con ese email');
    const h = await hashPassword(pwd);
    const user: UserRecord = {
      id: uid(),
      email,
      name,
      role,
      createdAt: now(),
      passwordHash: h.hash,
      salt: h.salt,
      iterations: h.iterations,
      failedLogins: 0,
    };
    await db.add('users', user);
    return user;
  }

  // ----------------------------------------------------------------- products
  products: ShopBackend['products'] = {
    list: async (query = {}) => {
      const user = await this.sessionUser();
      const staff = isStaff(user);
      const db = await getDb();
      let items = await db.getAll('products');
      if (!(staff && query.includeInactive)) items = items.filter((p) => p.active);
      if (query.category) items = items.filter((p) => p.category === query.category);
      if (query.gameSystem) items = items.filter((p) => p.gameSystem === query.gameSystem);
      if (query.inStockOnly) items = items.filter((p) => p.stock > 0);
      if (query.onlyLowStock) items = items.filter((p) => p.active && p.stock <= p.minStock);
      if (query.q) {
        const terms = normalize(query.q).split(/\s+/).filter(Boolean);
        items = items.filter((p) => {
          const hay = normalize([p.name, p.sku, p.barcode, p.category, p.gameSystem, p.faction, p.publisher, ...p.tags].filter(Boolean).join(' '));
          return terms.every((t) => hay.includes(t));
        });
      }
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      return items.map((p) => sanitizeProduct(p, staff));
    },

    get: async (id) => {
      const user = await this.sessionUser();
      const db = await getDb();
      const p = await db.get('products', id);
      if (!p) return null;
      if (!p.active && !isStaff(user)) return null;
      return sanitizeProduct(p, isStaff(user));
    },

    findByBarcode: async (code) => {
      await this.requireStaff();
      const clean = v.barcode(code);
      if (!clean) return null;
      const db = await getDb();
      const matches = await db.getAllFromIndex('products', 'barcode', clean);
      if (matches.length) return matches.find((m) => m.active) ?? matches[0]!;
      // También aceptamos búsqueda por SKU con la pistola (etiquetas internas)
      return (await db.getFromIndex('products', 'sku', clean.toUpperCase())) ?? null;
    },

    create: async (input) => {
      const user = await this.requireStaff();
      const data = this.validateProductInput(input, false) as ProductInput;
      const db = await getDb();
      if (data.barcode) {
        const dup = await db.getAllFromIndex('products', 'barcode', data.barcode);
        if (dup.length) throw new ValidationError(`Ya existe un producto con ese código de barras: "${dup[0]!.name}"`);
      }
      if (!data.sku) data.sku = `${normalize(data.category).slice(0, 3).toUpperCase()}-${randomToken(3).toUpperCase()}`;
      if (await db.getFromIndex('products', 'sku', data.sku)) throw new ValidationError('Ya existe un producto con ese SKU');
      const initialStock = v.int(input.stock ?? 0, 'stock inicial', { min: 0, max: 100_000 });
      const product: Product = {
        ...data,
        id: uid(),
        images: data.images ?? [],
        tags: data.tags ?? [],
        minStock: data.minStock ?? shopConfig.defaults.minStock,
        allowBackorder: data.allowBackorder ?? shopConfig.defaults.allowBackorder,
        stock: 0,
        active: true,
        createdAt: now(),
        updatedAt: now(),
      };
      await db.add('products', product);
      await this.learnBarcodePrefix(product);
      let result = product;
      if (initialStock > 0) {
        result = (await this.changeStock(product.id, initialStock, 'alta', user, { note: 'Alta de producto' })).product;
      } else {
        await this.changeStock(product.id, 0, 'alta', user, { note: 'Alta de producto', allowZeroDelta: true });
      }
      await this.audit('product.create', product.name, user.id);
      events.emit('product.created', { product: result });
      return result;
    },

    update: async (id, patch) => {
      const user = await this.requireStaff();
      const data = this.validateProductInput(patch, true);
      const db = await getDb();
      const p = await db.get('products', id);
      if (!p) throw new ValidationError('Producto no encontrado');
      if (data.barcode && data.barcode !== p.barcode) {
        const dup = (await db.getAllFromIndex('products', 'barcode', data.barcode)).filter((x) => x.id !== id);
        if (dup.length) throw new ValidationError(`Ese código de barras ya lo usa "${dup[0]!.name}"`);
      }
      if (data.sku !== undefined && !data.sku) delete data.sku;
      if (data.sku && data.sku !== p.sku) {
        const dup = await db.getFromIndex('products', 'sku', data.sku);
        if (dup && dup.id !== id) throw new ValidationError('Ese SKU ya está en uso');
      }
      const { stock: _ignored, ...safe } = data as ProductInput;
      const updated: Product = { ...p, ...safe, updatedAt: now() };
      await db.put('products', updated);
      await this.learnBarcodePrefix(updated);
      await this.audit('product.update', updated.name, user.id);
      events.emit('product.updated', { product: updated });
      return updated;
    },

    deactivate: async (id, reason, zeroStock) => {
      const user = await this.requireStaff();
      const note = v.str(reason, 'motivo', { min: 2, max: 300 });
      const db = await getDb();
      const p = await db.get('products', id);
      if (!p) throw new ValidationError('Producto no encontrado');
      if (zeroStock && p.stock > 0) await this.changeStock(id, -p.stock, 'baja', user, { note });
      else await this.changeStock(id, 0, 'baja', user, { note, allowZeroDelta: true });
      const fresh = (await db.get('products', id))!;
      fresh.active = false;
      fresh.updatedAt = now();
      await db.put('products', fresh);
      await this.audit('product.deactivate', `${p.name}: ${note}`, user.id);
      events.emit('product.updated', { product: fresh });
      return fresh;
    },

    reactivate: async (id) => {
      const user = await this.requireStaff();
      const db = await getDb();
      const p = await db.get('products', id);
      if (!p) throw new ValidationError('Producto no encontrado');
      p.active = true;
      p.updatedAt = now();
      await db.put('products', p);
      await this.changeStock(id, 0, 'reactivacion', user, { allowZeroDelta: true });
      await this.audit('product.reactivate', p.name, user.id);
      events.emit('product.updated', { product: p });
      return p;
    },

    remove: async (id) => {
      const user = await this.requireAdmin();
      const db = await getDb();
      const p = await db.get('products', id);
      if (!p) return;
      const orders = await db.getAll('orders');
      if (orders.some((o) => o.items.some((i) => i.productId === id))) {
        throw new ValidationError('Este producto tiene pedidos asociados. Usa "Dar de baja" en lugar de borrarlo.');
      }
      await db.delete('products', id);
      await this.audit('product.delete', p.name, user.id);
      events.emit('data.changed', {});
    },

    suggestFromBarcode: async (code) => {
      await this.requireStaff();
      if (!/^\d{12,13}$/.test(code)) return null;
      const map = await this.settings.get<Record<string, { publisher?: string; category?: string; gameSystem?: string }>>('gs1Prefixes', {});
      return map[code.padStart(13, '0').slice(0, 7)] ?? null;
    },
  };

  // ---------------------------------------------------------------- inventory
  inventory: ShopBackend['inventory'] = {
    adjust: async (productId, delta, type, note) => {
      const user = await this.requireStaff();
      const allowed: MovementType[] = ['entrada', 'salida', 'ajuste', 'devolucion', 'venta_tienda'];
      if (!allowed.includes(type)) throw new ValidationError('Tipo de movimiento no permitido');
      v.int(delta, 'cantidad', { min: -100_000, max: 100_000 });
      if (type === 'entrada' && delta <= 0) throw new ValidationError('Una entrada debe ser positiva');
      if (type === 'salida' && delta >= 0) throw new ValidationError('Una salida debe ser negativa');
      return this.changeStock(productId, delta, type, user, { note: note ? v.str(note, 'nota', { optional: true, max: 300 }) : undefined });
    },

    setCount: async (productId, counted, note) => {
      const user = await this.requireStaff();
      const c = v.int(counted, 'recuento', { min: 0, max: 100_000 });
      const db = await getDb();
      const p = await db.get('products', productId);
      if (!p) throw new ValidationError('Producto no encontrado');
      return this.changeStock(productId, c - p.stock, 'ajuste', user, { note: note || `Recuento físico: ${c}`, allowZeroDelta: true });
    },

    movements: async (productId, limit = 200) => {
      await this.requireStaff();
      const db = await getDb();
      const list = productId ? await db.getAllFromIndex('movements', 'productId', productId) : await db.getAll('movements');
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    },

    pendingDemand: async (productId) => {
      await this.requireStaff();
      return this.computeDemand(productId);
    },

    allocateBackorders: async (productId) => {
      const user = await this.requireStaff();
      const db = await getDb();
      const orders = (await db.getAll('orders'))
        .filter((o) => ACTIVE_ORDER.includes(o.status) && o.status !== 'pendiente_pago' && o.items.some((i) => i.productId === productId && i.backordered > 0))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      let allocated = 0;
      const ordersUpdated: number[] = [];
      for (const order of orders) {
        const p = await db.get('products', productId);
        if (!p || p.stock <= 0) break;
        const item = order.items.find((i) => i.productId === productId)!;
        const take = Math.min(item.backordered, p.stock);
        await this.changeStock(productId, -take, 'venta_online', user, { orderId: order.id, note: `Asignado a pedido #${order.number}` });
        item.backordered -= take;
        allocated += take;
        ordersUpdated.push(order.number);
        if (order.status === 'esperando_stock' && order.items.every((i) => i.backordered === 0)) {
          this.pushStatus(order, 'preparando', user.name, 'Stock completo asignado');
          events.emit('order.status', { order });
        } else {
          order.updatedAt = now();
        }
        await this.saveOrder(order);
      }
      if (allocated) await this.audit('stock.allocate', `${allocated} uds. a pedidos ${ordersUpdated.join(', ')}`, user.id);
      return { allocated, ordersUpdated };
    },
  };

  // ------------------------------------------------------------------- orders
  orders: ShopBackend['orders'] = {
    checkout: async (input: CheckoutInput) => {
      const user = await this.requireUser();
      const lines = await this.loadLines(input.lines);
      if (!['recogida', 'envio'].includes(input.shipping)) throw new ValidationError('Método de envío no válido');
      if (!['stripe', 'pago_recogida'].includes(input.paymentMethod)) throw new ValidationError('Método de pago no válido');
      if (input.paymentMethod === 'pago_recogida' && input.shipping !== 'recogida') throw new ValidationError('El pago en tienda solo es posible con recogida');
      const address = input.shipping === 'envio' ? v.str(input.address, 'dirección de envío', { min: 10, max: 300 }) : undefined;
      const items: OrderItem[] = [];
      for (const { product, qty } of lines) {
        if (!product.active) throw new ValidationError(`"${product.name}" ya no está disponible`);
        if (product.stock < qty && !product.allowBackorder) throw new ValidationError(`Solo quedan ${product.stock} uds. de "${product.name}"`);
        // El precio SIEMPRE se toma del catálogo, nunca del cliente
        items.push({ productId: product.id, name: product.name, price: product.price, qty, backordered: 0 });
      }
      const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
      const shippingCost = input.shipping === 'envio' && subtotal < shopConfig.shipping.freeFrom ? shopConfig.shipping.flatCost : 0;
      const order: Order = {
        id: uid(),
        number: await this.nextOrderNumber(),
        channel: 'online',
        customerId: user.id,
        customerName: user.name,
        customerEmail: user.email,
        items,
        subtotal,
        shippingCost,
        total: subtotal + shippingCost,
        status: 'pendiente_pago',
        shipping: input.shipping,
        address,
        paymentMethod: input.paymentMethod,
        stockCommitted: false,
        notes: input.notes ? v.str(input.notes, 'notas', { optional: true, max: 500 }) : undefined,
        history: [{ status: 'pendiente_pago', at: now(), by: user.name }],
        createdAt: now(),
        updatedAt: now(),
      };
      if (input.paymentMethod === 'pago_recogida') {
        await this.commitOrderStock(order, user);
        const back = order.items.some((i) => i.backordered > 0);
        this.pushStatus(order, back ? 'esperando_stock' : 'preparando', user.name, 'Reserva con pago en tienda');
        await this.notifyNewOrder(order);
      }
      await this.saveOrder(order);
      await this.audit('order.create', `#${order.number}`, user.id);
      events.emit('order.created', { order });
      return order;
    },

    confirmPayment: async (orderId, paymentRef) => {
      // En producción esto lo hace SOLO el webhook de Stripe en el servidor.
      const user = await this.requireUser();
      const db = await getDb();
      const order = await db.get('orders', orderId);
      if (!order) throw new ValidationError('Pedido no encontrado');
      if (order.customerId !== user.id && !isStaff(user)) throw new AuthError();
      if (order.status !== 'pendiente_pago') throw new ValidationError('Este pedido ya no está pendiente de pago');
      order.paymentRef = v.str(paymentRef, 'referencia de pago', { max: 120 });
      await this.commitOrderStock(order, user);
      const back = order.items.some((i) => i.backordered > 0);
      this.pushStatus(order, 'pagado', 'Pasarela de pago', `Ref. ${order.paymentRef}`);
      if (back) this.pushStatus(order, 'esperando_stock', 'Sistema', 'Algunas unidades están bajo pedido');
      await this.saveOrder(order);
      await this.notifyNewOrder(order);
      events.emit('order.paid', { order });
      return order;
    },

    posSale: async (input: PosSaleInput) => {
      const user = await this.requireStaff();
      if (!['efectivo', 'tarjeta_tpv'].includes(input.paymentMethod)) throw new ValidationError('Método de pago no válido');
      const lines = await this.loadLines(input.lines);
      const order: Order = {
        id: uid(),
        number: await this.nextOrderNumber(),
        channel: 'tienda',
        customerName: input.customerName ? v.str(input.customerName, 'cliente', { optional: true, max: 100 }) || 'Cliente en tienda' : 'Cliente en tienda',
        items: lines.map(({ product, qty }) => ({ productId: product.id, name: product.name, price: product.price, qty, backordered: 0 })),
        subtotal: 0,
        shippingCost: 0,
        total: 0,
        status: 'completado',
        shipping: 'recogida',
        paymentMethod: input.paymentMethod,
        stockCommitted: true,
        history: [{ status: 'completado', at: now(), by: user.name, note: 'Venta en mostrador' }],
        createdAt: now(),
        updatedAt: now(),
      };
      order.subtotal = order.items.reduce((s, i) => s + i.price * i.qty, 0);
      order.total = order.subtotal;
      for (const { product, qty } of lines) {
        // El artículo está físicamente en el mostrador: si el sistema dice que no hay,
        // descontamos lo que haya y dejamos constancia del descuadre.
        const take = Math.min(qty, Math.max(0, product.stock));
        const shortfall = qty - take;
        const note = `Ticket #${order.number}` + (shortfall ? ` · DESCUADRE: ${shortfall} ud. vendidas sin stock registrado` : '');
        if (take > 0) await this.changeStock(product.id, -take, 'venta_tienda', user, { orderId: order.id, note });
        else await this.changeStock(product.id, 0, 'venta_tienda', user, { orderId: order.id, note, allowZeroDelta: true });
      }
      await this.saveOrder(order);
      await this.audit('pos.sale', `#${order.number} ${order.total}`, user.id);
      events.emit('order.created', { order });
      events.emit('order.paid', { order });
      return order;
    },

    list: async (filter = {}) => {
      const user = await this.requireUser();
      const db = await getDb();
      let list: Order[];
      if (filter.mine || !isStaff(user)) list = await db.getAllFromIndex('orders', 'customerId', user.id);
      else list = await db.getAll('orders');
      if (filter.status) list = list.filter((o) => o.status === filter.status);
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    get: async (id) => {
      const user = await this.requireUser();
      const db = await getDb();
      const o = await db.get('orders', id);
      if (!o) return null;
      if (o.customerId !== user.id && !isStaff(user)) return null;
      return o;
    },

    setStatus: async (id, status, note) => {
      const user = await this.requireStaff();
      const db = await getDb();
      const o = await db.get('orders', id);
      if (!o) throw new ValidationError('Pedido no encontrado');
      if (status === 'cancelado') return this.orders.cancel(id, note || 'Cancelado por la tienda');
      if (o.status === 'cancelado' || o.status === 'completado') throw new ValidationError('El pedido ya está cerrado');
      if (o.status === 'pendiente_pago' && o.paymentMethod === 'stripe') throw new ValidationError('El pedido aún no está pagado');
      if (['preparando', 'listo_recogida', 'enviado', 'completado'].includes(status) && o.items.some((i) => i.backordered > 0)) {
        throw new ValidationError('Hay artículos pendientes de stock. Asigna stock antes de avanzar el pedido.');
      }
      this.pushStatus(o, status, user.name, note ? v.str(note, 'nota', { optional: true, max: 300 }) : undefined);
      await this.saveOrder(o);
      if (o.customerId) {
        await this.notify(o.customerId, 'info', `Pedido #${o.number}: ${status.replace('_', ' ')}`, note || 'El estado de tu pedido ha cambiado.', { link: '/cuenta' });
      }
      events.emit('order.status', { order: o });
      return o;
    },

    cancel: async (id, reason) => {
      const user = await this.requireUser();
      const db = await getDb();
      const o = await db.get('orders', id);
      if (!o) throw new ValidationError('Pedido no encontrado');
      const staff = isStaff(user);
      if (!staff && (o.customerId !== user.id || o.status !== 'pendiente_pago')) throw new AuthError('Solo puedes cancelar pedidos pendientes de pago');
      if (o.status === 'cancelado' || o.status === 'completado') throw new ValidationError('El pedido ya está cerrado');
      if (o.stockCommitted) {
        for (const item of o.items) {
          const served = item.qty - item.backordered;
          if (served > 0) await this.changeStock(item.productId, served, 'devolucion', user, { orderId: o.id, note: `Cancelación pedido #${o.number}` });
          item.backordered = 0;
        }
      }
      this.pushStatus(o, 'cancelado', user.name, v.str(reason, 'motivo', { max: 300 }));
      await this.saveOrder(o);
      await this.audit('order.cancel', `#${o.number}: ${reason}`, user.id);
      events.emit('order.status', { order: o });
      return o;
    },
  };

  private async notifyNewOrder(order: Order) {
    const back = order.items.filter((i) => i.backordered > 0);
    await this.notify('staff', 'nuevo_pedido', `Nuevo pedido #${order.number}`, `${order.customerName} · ${order.items.length} artículo(s)` + (back.length ? ` · ⚠ ${back.map((b) => `${b.backordered}× ${b.name}`).join(', ')} sin stock` : ''), {
      link: `/admin/pedidos/${order.id}`,
    });
  }

  // ----------------------------------------------------------------- requests
  requests: ShopBackend['requests'] = {
    create: async (input) => {
      const user = await this.requireUser();
      const db = await getDb();
      let product: Product | undefined;
      if (input.productId) product = await db.get('products', input.productId);
      const request: CustomerRequest = {
        id: uid(),
        customerId: user.id,
        customerName: user.name,
        customerEmail: user.email,
        productId: product?.id,
        productName: product?.name,
        text: v.str(input.text, 'descripción', { min: 3, max: 1000 }),
        qty: v.int(input.qty, 'cantidad', { min: 1, max: 50 }),
        status: 'abierta',
        createdAt: now(),
        updatedAt: now(),
      };
      // Limitación anti-spam: máx. 10 peticiones abiertas por cliente
      const open = (await db.getAllFromIndex('requests', 'customerId', user.id)).filter((r) => r.status === 'abierta');
      if (open.length >= 10) throw new ValidationError('Tienes demasiadas peticiones abiertas');
      await db.add('requests', request);
      await this.notify('staff', 'nueva_peticion', `Nueva petición de ${user.name}`, `${request.qty}× ${product?.name ?? request.text}`, { link: '/admin/peticiones', productId: product?.id });
      events.emit('request.created', { request });
      return request;
    },

    list: async (filter = {}) => {
      const user = await this.requireUser();
      const db = await getDb();
      let list = filter.mine || !isStaff(user) ? await db.getAllFromIndex('requests', 'customerId', user.id) : await db.getAll('requests');
      if (filter.status) list = list.filter((r) => r.status === filter.status);
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    update: async (id, patch) => {
      const user = await this.requireStaff();
      const db = await getDb();
      const r = await db.get('requests', id);
      await this.audit('request.update', `${id} ${patch.status ?? ''}`, user.id);
      if (!r) throw new ValidationError('Petición no encontrada');
      const prevStatus = r.status;
      if (patch.status) {
        if (!['abierta', 'en_gestion', 'disponible', 'cerrada', 'rechazada'].includes(patch.status)) throw new ValidationError('Estado no válido');
        r.status = patch.status;
      }
      if (patch.adminNote !== undefined) r.adminNote = v.str(patch.adminNote, 'nota', { optional: true, max: 500 }) || undefined;
      if (patch.productId !== undefined) {
        if (patch.productId === null) {
          r.productId = undefined;
          r.productName = undefined;
        } else {
          const p = await db.get('products', patch.productId);
          if (!p) throw new ValidationError('Producto no encontrado');
          r.productId = p.id;
          r.productName = p.name;
        }
      }
      r.updatedAt = now();
      await db.put('requests', r);
      if (patch.status && patch.status !== prevStatus) {
        await this.notify(r.customerId, 'peticion_actualizada', `Tu petición: ${r.productName ?? r.text.slice(0, 40)}`, `Nuevo estado: ${r.status}${r.adminNote ? ` — ${r.adminNote}` : ''}`, { link: '/cuenta' });
      }
      return r;
    },
  };

  // ------------------------------------------------------------ notifications
  notifications: ShopBackend['notifications'] = {
    list: async () => {
      const user = await this.sessionUser();
      if (!user) return [];
      const db = await getDb();
      const all = await db.getAll('notifications');
      const staff = isStaff(user);
      return all.filter((n) => n.audience === user.id || (staff && n.audience === 'staff')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
    },
    unreadCount: async () => (await this.notifications.list()).filter((n) => !n.read).length,
    markRead: async (id) => {
      const list = await this.notifications.list();
      const db = await getDb();
      for (const n of list) {
        if ((id === 'all' || n.id === id) && !n.read) await db.put('notifications', { ...n, read: true });
      }
      events.emit('notifications.changed', {});
    },
  };

  // -------------------------------------------------------------------- admin
  admin: ShopBackend['admin'] = {
    stats: async () => {
      await this.requireStaff();
      const db = await getDb();
      const products = await db.getAll('products');
      const orders = await db.getAll('orders');
      const requests = await db.getAll('requests');
      const active = products.filter((p) => p.active);
      const today = new Date().toISOString().slice(0, 10);
      const month = today.slice(0, 7);
      const paid = orders.filter((o) => o.status !== 'cancelado' && o.status !== 'pendiente_pago');
      return {
        products: products.length,
        activeProducts: active.length,
        units: active.reduce((s, p) => s + p.stock, 0),
        stockValue: active.reduce((s, p) => s + p.stock * (p.cost ?? Math.round(p.price * 0.6)), 0),
        lowStock: active.filter((p) => p.stock > 0 && p.stock <= p.minStock).length,
        outOfStock: active.filter((p) => p.stock === 0).length,
        pendingOrders: orders.filter((o) => ['pagado', 'preparando', 'listo_recogida'].includes(o.status)).length,
        waitingStockOrders: orders.filter((o) => o.status === 'esperando_stock').length,
        openRequests: requests.filter((r) => r.status === 'abierta' || r.status === 'en_gestion').length,
        salesToday: paid.filter((o) => o.createdAt.startsWith(today)).reduce((s, o) => s + o.total, 0),
        salesMonth: paid.filter((o) => o.createdAt.startsWith(month)).reduce((s, o) => s + o.total, 0),
      };
    },

    audit: async (limit = 300) => {
      await this.requireAdmin();
      const db = await getDb();
      return (await db.getAll('audit')).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
    },

    exportAll: async () => {
      const user = await this.requireAdmin();
      const db = await getDb();
      const dump: Record<string, unknown> = { format: 'template-shop-backup', version: 1, exportedAt: now() };
      for (const store of STORES) {
        if (store === 'sessions') continue;
        if (store === 'kv') {
          const keys = await db.getAllKeys('kv');
          dump.kv = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await db.get('kv', k)])));
        } else {
          dump[store] = await db.getAll(store);
        }
      }
      await this.audit('backup.export', undefined, user.id);
      return JSON.stringify(dump);
    },

    importAll: async (json) => {
      const user = await this.requireAdmin();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(json);
      } catch {
        throw new ValidationError('El archivo no es un JSON válido');
      }
      if (data.format !== 'template-shop-backup') throw new ValidationError('No es una copia de seguridad de esta tienda');
      const db = await getDb();
      for (const store of STORES) {
        if (store === 'sessions') continue;
        if (store === 'kv') {
          await db.clear('kv');
          for (const [k, val] of Object.entries((data.kv as Record<string, unknown>) ?? {})) await db.put('kv', val, k);
          continue;
        }
        const rows = data[store];
        if (!Array.isArray(rows)) continue;
        await db.clear(store);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for (const row of rows) await db.put(store, row as any);
      }
      await this.audit('backup.import', undefined, user.id);
      events.emit('data.changed', {});
    },

    seedDemo: async () => {
      const user = await this.requireStaff();
      for (const p of demoProducts()) {
        const db = await getDb();
        if (p.barcode && (await db.getAllFromIndex('products', 'barcode', p.barcode)).length) continue;
        await this.products.create(p);
      }
      await this.audit('demo.seed', undefined, user.id);
      events.emit('data.changed', {});
    },

    resetAll: async () => {
      await this.requireAdmin();
      const db = await getDb();
      for (const s of STORES) await db.clear(s);
      localStorage.removeItem(SESSION_KEY);
      events.emit('data.changed', {});
    },
  };

  // ----------------------------------------------------------------- settings
  settings: ShopBackend['settings'] = {
    get: async <T,>(key: string, fallback: T): Promise<T> => {
      const db = await getDb();
      const val = await db.get('kv', `setting:${key}`);
      return (val as T | undefined) ?? fallback;
    },
    set: async <T,>(key: string, value: T) => {
      await this.requireStaff();
      const db = await getDb();
      await db.put('kv', value, `setting:${key}`);
    },
  };
}
