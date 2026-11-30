// Motor de bÃºsqueda de productos compartido por la tienda, el inventario y el TPV.
// - Sin acentos ni mayÃºsculas, ignora signos ("40.000" = "40000", "T'au" = "tau").
// - BÃºsqueda por prefijo mientras se escribe ("pint" â†’ pinturas).
// - Singular/plural ("pinturas" = "pintura", "colores" = "color").
// - Tolera erratas (1 letra en palabras de 4+, 2 en palabras de 8+).
// - Abreviaturas configurables (40k, aos, mtgâ€¦) en shopConfig.searchAliases.
// - Ordena por relevancia: coincidencias en el nombre pesan mÃ¡s que en la descripciÃ³n.
import { shopConfig } from '../config/shop.config';
import type { Product } from './types';
import { normalize } from './format';

const STOPWORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'para', 'con', 'un', 'una', 'the', 'of', 'and', 'for', 'a']);

/** Texto â†’ palabras normalizadas */
export function tokenize(s: string): string[] {
  return normalize(s)
    .replace(/(\d)[.,](?=\d{3}\b)/g, '$1') // 40.000 / 40,000 â†’ 40000
    .replace(/['â€™`]/g, '') // t'au â†’ tau
    .split(/[^a-z0-9Ã±]+/)
    .filter(Boolean);
}

/** Plural â†’ singular aproximado (espaÃ±ol e inglÃ©s) */
function stem(w: string): string {
  if (w.length > 4 && /[^aeiou]es$/.test(w)) return w.slice(0, -2); // colores â†’ color
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1); // pinturas â†’ pintura
  return w;
}

/** Distancia de ediciÃ³n limitada (Damerau-Levenshtein simplificada) */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
  }
  return prev[b.length];
}

const aliasMap: Map<string, string[]> = new Map(
  Object.entries(shopConfig.searchAliases ?? {}).map(([k, v]) => [normalize(k), tokenize(v)]),
);

interface Term {
  /** Variantes aceptadas para este tÃ©rmino (la palabra, su singular y sus alias) */
  variants: string[];
}

function compile(q: string): Term[] {
  const words = tokenize(q);
  const useful = words.filter((w) => !STOPWORDS.has(w));
  return (useful.length ? useful : words).map((w) => {
    const variants = new Set([w, stem(w)]);
    for (const a of aliasMap.get(w) ?? []) variants.add(a);
    return { variants: [...variants] };
  });
}

/** Calidad de coincidencia de un tÃ©rmino con una palabra: 0 = nada, 1 errata, 2 prefijo, 3 exacta */
function matchWord(term: Term, word: string): number {
  let best = 0;
  const ws = stem(word);
  for (const v of term.variants) {
    if (word === v || ws === v || ws === stem(v)) return 3;
    if (word.startsWith(v) || (v.length >= 3 && ws.startsWith(stem(v)))) best = Math.max(best, 2);
    else if (best < 1 && v.length >= 4 && !/^\d+$/.test(v)) {
      const max = v.length >= 8 ? 2 : 1;
      // Contra la palabra completa y contra su comienzo (para bÃºsquedas a medio escribir)
      if (editDistance(v, word, max) <= max || (word.length > v.length && editDistance(v, word.slice(0, v.length), max) <= max)) best = 1;
    }
  }
  return best;
}

type Field = { words: string[]; weight: number };

function fieldsOf(p: Product, staff: boolean): Field[] {
  const f = (text: string | undefined, weight: number): Field => ({ words: text ? tokenize(text) : [], weight });
  const out = [
    f(p.name, 4),
    f(p.gameSystem, 2.5),
    f(p.faction, 2.5),
    f(p.category, 2),
    f(p.publisher, 2),
    f(p.tags.join(' '), 1.5),
    f(p.description, 0.6),
  ];
  if (staff) out.push(f(p.location, 1.5));
  return out;
}

export interface SearchOptions {
  /** Incluye campos internos (ubicaciÃ³n) */
  staff?: boolean;
  /** Si ningÃºn producto contiene todas las palabras, devuelve los que contengan la mayorÃ­a */
  partialFallback?: boolean;
  limit?: number;
}

/**
 * Filtra y ordena por relevancia. Sin consulta devuelve la lista tal cual.
 * `approximate` indica que no hubo coincidencias exactas y se muestran parecidas.
 */
export function searchProducts<T extends Product>(items: T[], q: string, opts: SearchOptions = {}): { items: T[]; approximate: boolean } {
  const query = q.trim();
  if (!query) return { items: opts.limit ? items.slice(0, opts.limit) : items, approximate: false };
  const raw = query.replace(/\s+/g, '').toLowerCase();
  const terms = compile(query);

  const scored = items.map((p) => {
    // CÃ³digo de barras / SKU: coincidencia exacta o por comienzo va siempre primero
    if (p.barcode && (p.barcode === raw || (raw.length >= 4 && p.barcode.startsWith(raw)))) return { p, score: 1000, matched: terms.length, strong: terms.length };
    const sku = p.sku.toLowerCase();
    if (sku === raw) return { p, score: 900, matched: terms.length, strong: terms.length };
    if (raw.length >= 3 && sku.startsWith(raw)) return { p, score: 500, matched: terms.length, strong: terms.length };

    const fields = fieldsOf(p, !!opts.staff);
    let score = 0;
    let matched = 0;
    let strong = 0; // tÃ©rminos encontrados sin errata (prefijo o exacto)
    for (const t of terms) {
      let best = 0;
      let quality = 0;
      for (const fl of fields) for (const w of fl.words) {
        const m = matchWord(t, w);
        if (m) {
          best = Math.max(best, m * fl.weight);
          quality = Math.max(quality, m);
        }
      }
      if (best > 0) matched++;
      if (quality >= 2) strong++;
      score += best;
    }
    // Bonus si el nombre contiene la frase tal cual
    if (normalize(p.name).includes(normalize(query))) score += 10;
    return { p, score, matched, strong };
  });

  let hits = scored.filter((s) => s.matched === terms.length && s.score > 0);
  let approximate = false;
  if (!hits.length && opts.partialFallback && terms.length > 1) {
    // Solo aproximaciones razonables: la mayorÃ­a de palabras encontradas tal cual (sin erratas)
    const need = Math.ceil(terms.length / 2);
    hits = scored.filter((s) => s.strong >= need);
    approximate = hits.length > 0;
  }
  hits.sort((a, b) => b.score - a.score || b.matched - a.matched || a.p.name.localeCompare(b.p.name, 'es'));
  const out = hits.map((s) => s.p);
  return { items: opts.limit ? out.slice(0, opts.limit) : out, approximate };
}
