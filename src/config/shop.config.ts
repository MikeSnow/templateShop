// ============================================================================
//  CONFIGURACIÓN DE LA TIENDA
//  Este es el ÚNICO archivo que hay que tocar para crear otra tienda a partir
//  de la plantilla: nombre, colores, categorías, sistemas de juego y palabras
//  clave para el autocompletado por foto (OCR).
// ============================================================================

export interface KeywordRule {
  /** Valor que se asigna si se detecta alguna palabra clave */
  value: string;
  /** Palabras/fragmentos a buscar (sin distinguir mayúsculas ni acentos) */
  keywords: string[];
  /** Categoría implícita (p.ej. un sistema de wargame implica "Miniaturas") */
  impliesCategory?: string;
  impliesPublisher?: string;
  /** Multiplicador para reglas más específicas (p.ej. Kill Team frente a 40k). Por defecto 1 */
  weight?: number;
}

export const shopConfig = {
  name: 'Bastión Lúdico',
  tagline: 'Wargames, juegos de mesa y modelismo',
  locale: 'es-ES',
  currency: 'EUR',
  contactEmail: 'hola@ejemplo.com',
  address: 'C/ Ejemplo 1, 28000 Madrid',
  theme: {
    accent: '#d4a72c',
    accent2: '#b3361f',
  },
  shipping: {
    flatCost: 495, // céntimos
    freeFrom: 7500,
    pickupEnabled: true,
  },
  /** Reglas de stock por defecto al crear productos */
  defaults: {
    minStock: 1,
    allowBackorder: true,
  },

  categories: [
    'Miniaturas',
    'Juegos de mesa',
    'Cartas coleccionables',
    'Rol',
    'Pinturas',
    'Herramientas y modelismo',
    'Libros y codex',
    'Accesorios',
    'Escenografía',
  ],

  categoryRules: [
    { value: 'Pinturas', keywords: ['paint', 'pintura', 'contrast', 'speedpaint', 'model color', 'game color', 'xpress', 'shade', 'wash', 'primer', 'imprimacion', 'spray'] },
    { value: 'Herramientas y modelismo', keywords: ['brush', 'pincel', 'clippers', 'alicate', 'cutter', 'cuter', 'glue', 'pegamento', 'cola', 'lima', 'file set', 'tool'] },
    { value: 'Libros y codex', keywords: ['codex', 'battletome', 'rulebook', 'reglamento', 'manual', 'libro', 'book', 'campaign book', 'army book'] },
    { value: 'Cartas coleccionables', keywords: ['booster', 'sobre', 'trading card', 'tcg', 'magic: the gathering', 'magic the gathering', 'pokemon', 'pokémon', 'yu-gi-oh', 'lorcana', 'one piece card'] },
    { value: 'Rol', keywords: ['roleplaying', 'role playing', 'juego de rol', 'dungeons', 'dragons', 'd&d', 'pathfinder', 'cthulhu', 'aventura', 'master screen', 'pantalla del dj'] },
    { value: 'Accesorios', keywords: ['dice', 'dados', 'sleeves', 'fundas', 'token', 'tape measure', 'cinta', 'carry case', 'maletin', 'deck box', 'tapete', 'playmat'] },
    { value: 'Escenografía', keywords: ['terrain', 'escenografia', 'scenery', 'ruins', 'ruinas', 'buildings', 'battlefield', 'mat '] },
    { value: 'Miniaturas', keywords: ['miniatures', 'miniaturas', 'citadel', 'combat patrol', 'vanguard', 'spearhead', 'starter set', 'squad', 'infantry', 'tank', 'unit', 'regiment', 'warband', 'plastic kit', 'models', 'figuras'] },
    { value: 'Juegos de mesa', keywords: ['board game', 'juego de mesa', 'jugadores', 'players', 'edad', 'ages', 'minutos', 'minutes', 'expansion', 'expansión', 'cooperative', 'cooperativo', 'familiar', 'party game'] },
  ] as KeywordRule[],

  gameSystems: [
    { value: 'Warhammer 40.000', keywords: ['warhammer 40', '40,000', '40.000', '40k', 'space marine', 'adeptus', 'astartes', 'necron', 'tyranid', 'ork', 'aeldari', 'chaos space', 'astra militarum', 'tau empire', "t'au", 'combat patrol'], impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'Kill Team', keywords: ['kill team'], weight: 3, impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'Age of Sigmar', keywords: ['age of sigmar', 'sigmar', 'stormcast', 'skaven', 'sylvaneth', 'soulblight', 'spearhead', 'vanguard'], impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'The Old World', keywords: ['old world', 'tomb kings', 'bretonnia'], weight: 3, impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'Horus Heresy', keywords: ['horus heresy', 'legiones astartes'], weight: 3, impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'Blood Bowl', keywords: ['blood bowl'], weight: 3, impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'Necromunda', keywords: ['necromunda'], weight: 3, impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'El Señor de los Anillos (SBG)', keywords: ['middle-earth', 'middle earth', 'tierra media', 'strategy battle game'], impliesCategory: 'Miniaturas', impliesPublisher: 'Games Workshop' },
    { value: 'Bolt Action', keywords: ['bolt action'], impliesCategory: 'Miniaturas', impliesPublisher: 'Warlord Games' },
    { value: 'Star Wars Legion', keywords: ['star wars: legion', 'star wars legion', 'legion'], impliesCategory: 'Miniaturas', impliesPublisher: 'Atomic Mass Games' },
    { value: 'Star Wars Shatterpoint', keywords: ['shatterpoint'], weight: 3, impliesCategory: 'Miniaturas', impliesPublisher: 'Atomic Mass Games' },
    { value: 'Marvel Crisis Protocol', keywords: ['crisis protocol'], impliesCategory: 'Miniaturas', impliesPublisher: 'Atomic Mass Games' },
    { value: 'Infinity', keywords: ['infinity', 'corvus belli'], impliesCategory: 'Miniaturas', impliesPublisher: 'Corvus Belli' },
    { value: 'Flames of War', keywords: ['flames of war'], impliesCategory: 'Miniaturas', impliesPublisher: 'Battlefront' },
    { value: 'Magic: The Gathering', keywords: ['magic: the gathering', 'magic the gathering', 'mtg'], impliesCategory: 'Cartas coleccionables', impliesPublisher: 'Wizards of the Coast' },
    { value: 'Pokémon TCG', keywords: ['pokemon', 'pokémon'], impliesCategory: 'Cartas coleccionables', impliesPublisher: 'The Pokémon Company' },
    { value: 'Dungeons & Dragons', keywords: ['dungeons & dragons', 'dungeons and dragons', 'd&d'], impliesCategory: 'Rol', impliesPublisher: 'Wizards of the Coast' },
  ] as KeywordRule[],

  publishers: [
    { value: 'Games Workshop', keywords: ['games workshop', 'citadel', 'warhammer'] },
    { value: 'Vallejo', keywords: ['vallejo', 'model color', 'game color', 'xpress color'] },
    { value: 'The Army Painter', keywords: ['army painter', 'speedpaint', 'warpaints'] },
    { value: 'Asmodee', keywords: ['asmodee'] },
    { value: 'Devir', keywords: ['devir'] },
    { value: 'Edge Entertainment', keywords: ['edge entertainment', 'edge studio'] },
    { value: 'Maldito Games', keywords: ['maldito games'] },
    { value: 'SD Games', keywords: ['sd games'] },
    { value: 'Warlord Games', keywords: ['warlord games'] },
    { value: 'Corvus Belli', keywords: ['corvus belli'] },
    { value: 'Atomic Mass Games', keywords: ['atomic mass'] },
    { value: 'Wizards of the Coast', keywords: ['wizards of the coast'] },
    { value: 'Gamegenic', keywords: ['gamegenic'] },
  ] as KeywordRule[],

  /** Abreviaturas del buscador: lo que escribe el cliente → palabra que aparece en los productos */
  searchAliases: {
    '40k': '40000',
    'w40k': '40000',
    'wh40k': '40000',
    'aos': 'sigmar',
    'sbg': 'anillos',
    'lotr': 'anillos',
    'mtg': 'magic',
    'dnd': 'dragons',
    'tow': 'old',
    'hh': 'heresy',
    'pincel': 'brush',
    'brush': 'pincel',
    'paint': 'pintura',
    'dados': 'dice',
    'dice': 'dados',
    'fundas': 'sleeves',
    'sleeves': 'fundas',
    'marines': 'marine',
  } as Record<string, string>,
};

export type ShopConfig = typeof shopConfig;
