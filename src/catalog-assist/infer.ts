// Deduce categoría, sistema de juego, fabricante y nombre a partir de texto
// (OCR de la caja o resultado de una base de datos EAN). 100 % local y gratis.
import { shopConfig, type KeywordRule } from '../config/shop.config';
import { normalize } from '../core/format';

export interface Suggestion {
  name?: string;
  nameCandidates: string[];
  category?: string;
  gameSystem?: string;
  publisher?: string;
  description?: string;
  /** Cifras de jugadores/edad/duración detectadas en cajas de juegos de mesa */
  specs: string[];
  sources: string[];
}

function bestRule(text: string, rules: KeywordRule[]): KeywordRule | undefined {
  let best: { rule: KeywordRule; score: number } | undefined;
  for (const rule of rules) {
    let score = 0;
    for (const kw of rule.keywords) {
      const k = normalize(kw);
      if (text.includes(k)) score += k.length; // coincidencias más largas pesan más
    }
    score *= rule.weight ?? 1;
    if (score > 0 && (!best || score > best.score)) best = { rule, score };
  }
  return best?.rule;
}

/** Elige posibles nombres de producto entre las líneas del OCR */
function nameCandidates(raw: string): string[] {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.replace(/[^\p{L}\p{N}\s:'&.,!\-–]/gu, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 4 && l.length <= 70)
    .filter((l) => (l.match(/\p{L}/gu)?.length ?? 0) / l.length > 0.6) // mayoría letras
    .filter((l) => !/www\.|\.com|warning|advertencia|choking|piezas pequeñas|small parts|made in|fabricado/i.test(l));
  // Prioriza líneas con más letras mayúsculas/palabras (suelen ser el título)
  const scored = lines.map((l) => {
    const words = l.split(' ').filter((w) => w.length > 1);
    const upper = (l.match(/\p{Lu}/gu)?.length ?? 0) / Math.max(1, l.replace(/\s/g, '').length);
    return { l, score: words.length * 2 + upper * 10 - Math.abs(l.length - 25) / 8 };
  });
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { l } of scored) {
    const tidy = l.length > 3 && l === l.toUpperCase() ? l.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()) : l;
    const key = normalize(tidy);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tidy);
    }
    if (out.length >= 5) break;
  }
  return out;
}

function boardGameSpecs(text: string): string[] {
  const specs: string[] = [];
  const players = text.match(/(\d{1,2})\s?[-–]\s?(\d{1,2})\s?(jugadores|players|jug)/i);
  if (players) specs.push(`${players[1]}-${players[2]} jugadores`);
  const age = text.match(/(\d{1,2})\s?\+\s?(años|anos|years|ages)?/i) ?? text.match(/(ages|edad)\s?(\d{1,2})\+?/i);
  if (age) specs.push(`+${age[1]?.match(/\d/) ? age[1] : age[2]} años`);
  const mins = text.match(/(\d{2,3})(\s?[-–]\s?\d{2,3})?\s?(min|minutos|minutes)/i);
  if (mins) specs.push(`${mins[1]}${mins[2] ?? ''} minutos`);
  return specs;
}

export function inferFromText(rawText: string, source: string): Suggestion {
  const text = normalize(rawText);
  const system = bestRule(text, shopConfig.gameSystems);
  const category = bestRule(text, shopConfig.categoryRules);
  const publisher = bestRule(text, shopConfig.publishers);
  const specs = boardGameSpecs(rawText);
  const cands = nameCandidates(rawText);
  return {
    name: cands[0],
    nameCandidates: cands,
    gameSystem: system?.value,
    category: category?.value ?? system?.impliesCategory ?? (specs.length ? 'Juegos de mesa' : undefined),
    publisher: publisher?.value ?? system?.impliesPublisher,
    specs,
    sources: [source],
  };
}

/** Mezcla sugerencias: la primera fuente con dato gana */
export function mergeSuggestions(list: Suggestion[]): Suggestion {
  const out: Suggestion = { nameCandidates: [], specs: [], sources: [] };
  for (const s of list) {
    out.name ??= s.name;
    out.category ??= s.category;
    out.gameSystem ??= s.gameSystem;
    out.publisher ??= s.publisher;
    out.description ??= s.description;
    for (const c of s.nameCandidates) if (!out.nameCandidates.includes(c)) out.nameCandidates.push(c);
    for (const c of s.specs) if (!out.specs.includes(c)) out.specs.push(c);
    out.sources.push(...s.sources);
  }
  return out;
}

/** Genera una descripción base editable */
export function draftDescription(s: { name?: string; category?: string; gameSystem?: string; publisher?: string; faction?: string; specs?: string[] }): string {
  const parts: string[] = [];
  if (s.category === 'Miniaturas') {
    parts.push(`${s.name ?? 'Kit de miniaturas'}${s.gameSystem ? ` para ${s.gameSystem}` : ''}${s.faction ? ` (${s.faction})` : ''}.`);
    parts.push('Miniaturas sin montar ni pintar. Se requiere pegamento y pinturas (no incluidos).');
  } else if (s.category === 'Juegos de mesa') {
    parts.push(`${s.name ?? 'Juego de mesa'}${s.publisher ? `, editado por ${s.publisher}` : ''}.`);
    if (s.specs?.length) parts.push(s.specs.join(' · ') + '.');
  } else if (s.category === 'Pinturas') {
    parts.push(`${s.name ?? 'Pintura'}${s.publisher ? ` de ${s.publisher}` : ''}. Pintura acrílica para miniaturas.`);
  } else {
    parts.push(`${s.name ?? 'Producto'}${s.publisher ? ` de ${s.publisher}` : ''}${s.gameSystem ? ` · ${s.gameSystem}` : ''}.`);
  }
  return parts.join(' ');
}
