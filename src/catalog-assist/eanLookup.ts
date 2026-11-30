// Búsqueda del código de barras en bases de datos públicas y gratuitas.
// Cobertura limitada para wargames, por eso se combina con OCR y con el
// catálogo propio que la tienda va construyendo.
import { inferFromText, type Suggestion } from './infer';

interface Source {
  name: string;
  fetch(code: string, signal: AbortSignal): Promise<Suggestion | null>;
}

const openProductsFacts: Source = {
  name: 'Open Products Facts',
  async fetch(code, signal) {
    const res = await fetch(`https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands,categories`, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { status: number; product?: { product_name?: string; brands?: string; categories?: string } };
    if (json.status !== 1 || !json.product?.product_name) return null;
    const p = json.product;
    const s = inferFromText(`${p.product_name}\n${p.brands ?? ''}\n${p.categories ?? ''}`, this.name);
    s.name = p.product_name;
    s.nameCandidates = [p.product_name!, ...s.nameCandidates.filter((c) => c !== p.product_name)];
    if (p.brands && !s.publisher) s.publisher = p.brands.split(',')[0]!.trim();
    return s;
  },
};

const upcItemDb: Source = {
  name: 'UPCitemdb',
  async fetch(code, signal) {
    // Endpoint de prueba gratuito (límite diario por IP)
    const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { items?: { title?: string; brand?: string; description?: string; category?: string }[] };
    const item = json.items?.[0];
    if (!item?.title) return null;
    const s = inferFromText(`${item.title}\n${item.brand ?? ''}\n${item.category ?? ''}\n${item.description ?? ''}`, this.name);
    s.name = item.title;
    s.nameCandidates = [item.title, ...s.nameCandidates.filter((c) => c !== item.title)];
    if (item.brand && !s.publisher) s.publisher = item.brand;
    if (item.description) s.description = item.description.slice(0, 1000);
    return s;
  },
};

export async function lookupBarcode(code: string): Promise<Suggestion[]> {
  if (!/^\d{8,14}$/.test(code)) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  const results = await Promise.allSettled([openProductsFacts, upcItemDb].map((s) => s.fetch(code, controller.signal)));
  clearTimeout(timer);
  return results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
}
