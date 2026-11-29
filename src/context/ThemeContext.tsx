import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { dataStore } from '../data/store';
import type { ThemeMode } from '../types/models';
import { useToast } from './ToastContext';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('cyber-lab');
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    dataStore
      .getTheme()
      .then((savedTheme) => {
        if (active) {
          setThemeState(savedTheme);
          document.documentElement.setAttribute('data-theme', savedTheme);
        }
      })
      .catch(() => {
        if (active) {
          document.documentElement.setAttribute('data-theme', 'cyber-lab');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    setThemeState(nextTheme);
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
