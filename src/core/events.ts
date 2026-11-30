// Bus de eventos tipado. El núcleo emite eventos y los plugins se suscriben
// sin que el núcleo tenga que conocerlos.
import type { CustomerRequest, Order, Product, StockMovement } from './types';

export interface ShopEvents {
  'product.created': { product: Product };
  'product.updated': { product: Product };
  'stock.changed': { product: Product; movement: StockMovement };
  'order.created': { order: Order };
  'order.paid': { order: Order };
  'order.status': { order: Order };
  'request.created': { request: CustomerRequest };
  'notifications.changed': Record<string, never>;
  'data.changed': Record<string, never>;
}

type Handler<T> = (payload: T) => void;

class EventBus {
  private handlers = new Map<keyof ShopEvents, Set<Handler<never>>>();

  on<K extends keyof ShopEvents>(event: K, handler: Handler<ShopEvents[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => set!.delete(handler as Handler<never>);
  }

  emit<K extends keyof ShopEvents>(event: K, payload: ShopEvents[K]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const h of set) {
      try {
        (h as Handler<ShopEvents[K]>)(payload);
      } catch (err) {
        // Un plugin defectuoso no debe tumbar la tienda
        console.error(`[events] handler de "${event}" falló`, err);
      }
    }
  }
}

export const events = new EventBus();
