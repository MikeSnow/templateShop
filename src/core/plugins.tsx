// Sistema de plugins.
// Un plugin puede: añadir páginas al panel de administración, acciones sobre
// productos, widgets del panel principal y suscribirse a eventos del núcleo.
// Se activan/desactivan desde Admin > Plugins sin tocar código.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { backend, type ShopBackend } from '../backend';
import { shopConfig, type ShopConfig } from '../config/shop.config';
import { events } from './events';
import type { Product } from './types';
import { allPlugins } from '../plugins';
import { useAuth } from '../state/auth';
import { toast } from '../state/toast';

export interface PluginContext {
  backend: ShopBackend;
  events: typeof events;
  config: ShopConfig;
  toast: typeof toast;
}

export interface ShopPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  icon: string;
  defaultEnabled?: boolean;
  adminPages?: { path: string; label: string; icon: string; Component: ComponentType }[];
  productActions?: { id: string; label: string; run(product: Product, ctx: PluginContext): void | Promise<void> }[];
  dashboardWidgets?: { id: string; Component: ComponentType }[];
  /** Se ejecuta al activarse; puede devolver una función de limpieza */
  setup?(ctx: PluginContext): void | (() => void);
}

export const pluginContext: PluginContext = { backend, events, config: shopConfig, toast };

interface PluginsState {
  all: ShopPlugin[];
  enabled: ShopPlugin[];
  isEnabled(id: string): boolean;
  setEnabled(id: string, on: boolean): Promise<void>;
}

const Ctx = createContext<PluginsState | null>(null);

export function PluginsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [flags, setFlags] = useState<Record<string, boolean>>({});

  useEffect(() => {
    backend.settings.get<Record<string, boolean>>('plugins.enabled', {}).then(setFlags);
  }, []);

  const isEnabled = useCallback((id: string) => {
    const p = allPlugins.find((x) => x.id === id);
    return flags[id] ?? p?.defaultEnabled ?? false;
  }, [flags]);

  const enabled = useMemo(() => allPlugins.filter((p) => isEnabled(p.id)), [isEnabled]);

  // Los plugins con lógica de fondo solo se ejecutan con sesión de personal
  const staff = user?.role === 'admin' || user?.role === 'staff';
  useEffect(() => {
    if (!staff) return;
    const cleanups = enabled.map((p) => {
      try {
        return p.setup?.(pluginContext);
      } catch (err) {
        console.error(`[plugin ${p.id}] error en setup`, err);
        return undefined;
      }
    });
    return () => cleanups.forEach((c) => c?.());
  }, [enabled, staff]);

  const setEnabled = useCallback(async (id: string, on: boolean) => {
    const next = { ...flags, [id]: on };
    await backend.settings.set('plugins.enabled', next);
    setFlags(next);
  }, [flags]);

  return <Ctx.Provider value={{ all: allPlugins, enabled, isEnabled, setEnabled }}>{children}</Ctx.Provider>;
}

export function usePlugins(): PluginsState {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePlugins fuera de PluginsProvider');
  return c;
}
