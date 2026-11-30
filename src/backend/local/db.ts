import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppNotification, AuditEntry, CustomerRequest, Order, Product, StockMovement, User } from '../../core/types';

export interface UserRecord extends User {
  passwordHash: string;
  salt: string;
  iterations: number;
  failedLogins: number;
  lockedUntil?: number;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: number;
  createdAt: number;
}

export interface ShopDB extends DBSchema {
  users: { key: string; value: UserRecord; indexes: { email: string } };
  sessions: { key: string; value: SessionRecord };
  products: { key: string; value: Product; indexes: { barcode: string; sku: string } };
  movements: { key: string; value: StockMovement; indexes: { productId: string; createdAt: string } };
  orders: { key: string; value: Order; indexes: { customerId: string; createdAt: string } };
  requests: { key: string; value: CustomerRequest; indexes: { customerId: string; productId: string } };
  notifications: { key: string; value: AppNotification; indexes: { createdAt: string } };
  kv: { key: string; value: unknown };
  audit: { key: string; value: AuditEntry; indexes: { at: string } };
}

export const STORES = ['users', 'sessions', 'products', 'movements', 'orders', 'requests', 'notifications', 'kv', 'audit'] as const;

let dbPromise: Promise<IDBPDatabase<ShopDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<ShopDB>> {
  dbPromise ??= openDB<ShopDB>('template-shop', 1, {
    upgrade(db) {
      db.createObjectStore('users', { keyPath: 'id' }).createIndex('email', 'email', { unique: true });
      db.createObjectStore('sessions', { keyPath: 'tokenHash' });
      const products = db.createObjectStore('products', { keyPath: 'id' });
      products.createIndex('barcode', 'barcode', { unique: false });
      products.createIndex('sku', 'sku', { unique: true });
      const movements = db.createObjectStore('movements', { keyPath: 'id' });
      movements.createIndex('productId', 'productId');
      movements.createIndex('createdAt', 'createdAt');
      const orders = db.createObjectStore('orders', { keyPath: 'id' });
      orders.createIndex('customerId', 'customerId');
      orders.createIndex('createdAt', 'createdAt');
      const requests = db.createObjectStore('requests', { keyPath: 'id' });
      requests.createIndex('customerId', 'customerId');
      requests.createIndex('productId', 'productId');
      db.createObjectStore('notifications', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      db.createObjectStore('kv');
      db.createObjectStore('audit', { keyPath: 'id' }).createIndex('at', 'at');
    },
  });
  return dbPromise;
}
