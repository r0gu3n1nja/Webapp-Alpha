import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { dataStore } from '../../data/store';
import type { SearchResult } from '../../types/models';

export const SEARCH_MIN_CHARS = 2;
const DEBOUNCE_MS = 200;

/** Debounced search for the signed-in Owner; nothing runs below SEARCH_MIN_CHARS. */
export function useSearch(query: string, enabled = true) {
  const { effectiveViewer } = useAuth();
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = query.trim();
  const active = enabled && trimmed.length >= SEARCH_MIN_CHARS;

  useEffect(() => {
    setError(null);
    if (!active) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      dataStore
        .search(effectiveViewer, trimmed)
        .then((found) => {
          if (!cancelled) setResults(found);
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Search failed.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, trimmed, effectiveViewer]);

  return { results, loading, error, active };
}
