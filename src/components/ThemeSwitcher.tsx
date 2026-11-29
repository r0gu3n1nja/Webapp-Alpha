import { Shield, Sun, Terminal } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { THEME_OPTIONS } from '../types/models';
import type { ThemeMode } from '../types/models';
import styles from './ThemeSwitcher.module.css';

function ThemeIcon({ mode }: { mode: ThemeMode }) {
  if (mode === 'terminal') {
    return <Terminal size={13} aria-hidden="true" />;
  }
  if (mode === 'blueprint') {
    return <Sun size={13} aria-hidden="true" />;
  }
  return <Shield size={13} aria-hidden="true" />;
}

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();

  return (
    <div className={styles.switcher} role="group" aria-label="Workspace theme">
      {THEME_OPTIONS.map((option) => {
        const active = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            className={`${styles.option} ${active ? styles.optionActive : ''}`}
            aria-pressed={active}
            title={`${option.name} (${option.polarity})`}
            onClick={() => setTheme(option.id)}
          >
            <ThemeIcon mode={option.id} />
            <span>{option.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
