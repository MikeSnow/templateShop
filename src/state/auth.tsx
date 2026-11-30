import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { backend } from '../backend';
import type { User } from '../core/types';

interface AuthState {
  user: User | null;
  loading: boolean;
  needsSetup: boolean;
  isStaff: boolean;
  refresh(): Promise<void>;
  login(email: string, password: string): Promise<User>;
  register(name: string, email: string, password: string): Promise<User>;
  logout(): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const refresh = useCallback(async () => {
    const [u, setup] = await Promise.all([backend.auth.currentUser(), backend.auth.needsSetup()]);
    setUser(u);
    setNeedsSetup(setup);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    // Cierra la sesión en todas las pestañas a la vez
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'ts.session') refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  const value: AuthState = {
    user,
    loading,
    needsSetup,
    isStaff: user?.role === 'admin' || user?.role === 'staff',
    refresh,
    login: async (email, password) => {
      const u = await backend.auth.login(email, password);
      setUser(u);
      return u;
    },
    register: async (name, email, password) => {
      const u = await backend.auth.register({ name, email, password });
      setUser(u);
      return u;
    },
    logout: async () => {
      await backend.auth.logout();
      setUser(null);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}
