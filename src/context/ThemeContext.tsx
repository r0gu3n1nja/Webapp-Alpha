import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { dataStore } from '../data/store';
import type { ThemeMode } from '../types/models';
import { useToast } from './ToastContext';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// The data-theme attribute is the source of truth: public/theme.js sets it before first paint
// and again when the device's light/dark setting changes.
function subscribeToTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function readTheme(): ThemeMode {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeToTheme, readTheme);
  const { showToast } = useToast();

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    document.documentElement.setAttribute('data-theme', nextTheme);
    dataStore.saveTheme(nextTheme).catch((err: unknown) => {
      showToast(
        err instanceof Error ? err.message : 'Theme changed but could not be saved.',
        'error',
      );
    });
  }, [showToast]);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside a ThemeProvider.');
  }
  return ctx;
}
