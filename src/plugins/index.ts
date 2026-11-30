// Registro de plugins disponibles. Para añadir uno nuevo: créalo en esta carpeta
// e inclúyelo en la lista. Se activa/desactiva desde Admin > Plugins.
import type { ShopPlugin } from '../core/plugins';
import { exportPlugin } from './exportCsv';
import { reorderPlugin } from './reorder';
import { socialPlugin } from './social';

export const allPlugins: ShopPlugin[] = [socialPlugin, reorderPlugin, exportPlugin];
