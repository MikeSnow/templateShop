// Catálogo de demostración. Los códigos EAN son ficticios (con dígito de control válido).
import type { ProductInput } from '../core/types';

function ean(base12: string): string {
  const d = base12.split('').map(Number);
  const sum = d.reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 1 : 3), 0);
  return base12 + ((10 - (sum % 10)) % 10);
}

type Seed = Omit<ProductInput, 'images' | 'tags' | 'allowBackorder' | 'minStock'> & Partial<ProductInput>;

const items: Seed[] = [
  { sku: 'W40K-CP-SM', barcode: ean('501192100001'), name: 'Combat Patrol: Marines Espaciales', category: 'Miniaturas', gameSystem: 'Warhammer 40.000', faction: 'Space Marines', publisher: 'Games Workshop', price: 13000, cost: 8450, stock: 4, location: 'A1', description: 'Caja de inicio para empezar un ejército de Marines Espaciales: incluye varias unidades de infantería, un personaje y un vehículo. Requiere montaje y pintura.', featured: true },
  { sku: 'W40K-INTER', barcode: ean('501192100002'), name: 'Intercessors', category: 'Miniaturas', gameSystem: 'Warhammer 40.000', faction: 'Space Marines', publisher: 'Games Workshop', price: 6000, cost: 3900, stock: 2, location: 'A1', description: '10 miniaturas de plástico de Intercessors con opciones de armamento.' },
  { sku: 'W40K-NEC-WAR', barcode: ean('501192100003'), name: 'Guerreros Necrones', category: 'Miniaturas', gameSystem: 'Warhammer 40.000', faction: 'Necrones', publisher: 'Games Workshop', price: 4250, cost: 2760, stock: 0, location: 'A2', description: '20 guerreros necrones y 3 enjambres de escarabajos canópticos.' },
  { sku: 'KT-STARTER', barcode: ean('501192100004'), name: 'Kill Team: Caja de inicio', category: 'Miniaturas', gameSystem: 'Kill Team', publisher: 'Games Workshop', price: 7500, cost: 4875, stock: 3, location: 'A3', description: 'Todo lo necesario para empezar a jugar a Kill Team: dos equipos, escenografía y reglamento.', featured: true },
  { sku: 'AOS-SPEAR-SC', barcode: ean('501192100005'), name: 'Spearhead: Stormcast Eternals', category: 'Miniaturas', gameSystem: 'Age of Sigmar', faction: 'Stormcast Eternals', publisher: 'Games Workshop', price: 12000, cost: 7800, stock: 1, location: 'B1', description: 'Ejército listo para jugar en formato Spearhead.' },
  { sku: 'BA-US-STARTER', barcode: ean('505612300001'), name: 'Bolt Action: Ejército de inicio EE.UU.', category: 'Miniaturas', gameSystem: 'Bolt Action', faction: 'Estados Unidos', publisher: 'Warlord Games', price: 9500, cost: 6200, stock: 2, location: 'B2', description: 'Ejército de inicio 28 mm de la Segunda Guerra Mundial.' },
  { sku: 'INF-NA2-PACK', barcode: ean('842003500001'), name: 'Infinity: Pack de inicio', category: 'Miniaturas', gameSystem: 'Infinity', publisher: 'Corvus Belli', price: 5490, cost: 3500, stock: 5, location: 'B3', description: 'Miniaturas metálicas de alta calidad para Infinity N5.' },
  { sku: 'BG-CATAN', barcode: ean('841234500001'), name: 'Catan', category: 'Juegos de mesa', publisher: 'Devir', price: 4500, cost: 2900, stock: 6, location: 'J1', description: 'Clásico de comercio y construcción. 3-4 jugadores, 10+ años, 75 minutos.', featured: true },
  { sku: 'BG-AZUL', barcode: ean('841234500002'), name: 'Azul', category: 'Juegos de mesa', publisher: 'Asmodee', price: 3995, cost: 2550, stock: 3, location: 'J1', description: 'Juego abstracto de colocación de azulejos. 2-4 jugadores, 8+ años.' },
  { sku: 'BG-GLOOM', barcode: ean('841234500003'), name: 'Gloomhaven: Fauces del León', category: 'Juegos de mesa', publisher: 'Asmodee', price: 4999, cost: 3200, stock: 1, location: 'J2', description: 'Juego cooperativo de campaña táctica. 1-4 jugadores.' },
  { sku: 'BG-DIXIT', barcode: ean('841234500004'), name: 'Dixit', category: 'Juegos de mesa', publisher: 'Asmodee', price: 3290, cost: 2100, stock: 0, location: 'J2', description: 'Juego de narración e imaginación para toda la familia.' },
  { sku: 'PNT-CONTR-BLK', barcode: ean('501192100010'), name: 'Pintura Contrast: Black Templar', category: 'Pinturas', publisher: 'Games Workshop', price: 795, cost: 480, stock: 12, minStock: 4, location: 'P1', description: 'Pintura Contrast de 18 ml.' },
  { sku: 'PNT-VAL-SET', barcode: ean('842966000001'), name: 'Vallejo Game Color: Set básico 16 colores', category: 'Pinturas', publisher: 'Vallejo', price: 3495, cost: 2100, stock: 3, minStock: 2, location: 'P2', description: 'Set de 16 pinturas acrílicas de 17 ml.' },
  { sku: 'TOOL-CLIP', barcode: ean('501192100011'), name: 'Alicates de corte para modelismo', category: 'Herramientas y modelismo', publisher: 'Games Workshop', price: 2400, cost: 1400, stock: 4, location: 'P3', description: 'Alicates de precisión para separar piezas de la matriz.' },
  { sku: 'ACC-DICE-D6', barcode: ean('400000000001'), name: 'Set de 12 dados D6 (16 mm)', category: 'Accesorios', publisher: 'Gamegenic', price: 995, cost: 500, stock: 20, minStock: 5, location: 'C1', description: 'Dados de 6 caras con esquinas redondeadas.' },
  { sku: 'ROL-DND-PHB', barcode: ean('978841100001'), name: 'D&D: Manual del Jugador (2024)', category: 'Rol', gameSystem: 'Dungeons & Dragons', publisher: 'Wizards of the Coast', price: 5495, cost: 3600, stock: 2, location: 'L1', description: 'Reglamento básico de Dungeons & Dragons, 5ª edición revisada.' },
  { sku: 'W40K-CODEX-SM', barcode: ean('501192100012'), name: 'Codex: Marines Espaciales', category: 'Libros y codex', gameSystem: 'Warhammer 40.000', faction: 'Space Marines', publisher: 'Games Workshop', price: 4500, cost: 2900, stock: 1, location: 'L2', description: 'Reglas, trasfondo y hojas de datos para Marines Espaciales.' },
];

export function demoProducts(): ProductInput[] {
  return items.map((s) => ({
    images: [],
    tags: [],
    allowBackorder: true,
    minStock: 1,
    ...s,
  }));
}
