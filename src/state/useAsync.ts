import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { events } from '../core/events';

/** Carga datos asíncronos y los recarga cuando cambian los datos globales */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList = []) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => events.on('data.changed', () => reload()), [reload]);

  return { data, error, loading, reload, setData };
}

/** Ejecuta una acción mostrando estado "ocupado" y errores */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <R,>(fn: () => Promise<R>, onError?: (e: unknown) => void): Promise<R | undefined> => {
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      onError?.(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, run };
}
