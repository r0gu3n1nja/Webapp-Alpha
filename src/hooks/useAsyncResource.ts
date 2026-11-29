import { useCallback, useEffect, useRef, useState } from 'react';
import { dataStore } from '../data/store';

export interface AsyncResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/**
 * Shared async data-fetching hook that subscribes to store mutations
 * and exposes { data, loading, error, reload }.
 */
export function useAsyncResource<T>(
  fetcher: () => Promise<T>,
  deps: ReadonlyArray<unknown>,
  subscribeToStore: boolean = true,
): AsyncResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  // Only the newest request may write state, so a slow response for old deps can't overwrite new data.
  const requestIdRef = useRef(0);

  fetcherRef.current = fetcher;

  const run = useCallback(async (background: boolean) => {
    const requestId = ++requestIdRef.current;
    if (!background) {
      setLoading(true);
      setError(null);
    }
    try {
      const result = await fetcherRef.current();
      if (requestId === requestIdRef.current) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err instanceof Error ? err.message : 'Something went wrong while loading data.');
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void run(false);
    const unsubscribe = subscribeToStore ? dataStore.subscribe(() => void run(true)) : () => {};
    return () => {
      requestIdRef.current += 1;
      unsubscribe();
    };
  }, [run, subscribeToStore, ...deps]);

  const reload = useCallback(() => run(false), [run]);

  return { data, loading, error, reload };
}
