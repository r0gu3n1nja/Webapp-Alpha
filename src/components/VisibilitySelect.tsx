import { Link2, Lock, Users } from 'lucide-react';
import type { Visibility } from '../types/models';
import styles from './VisibilitySelect.module.css';

interface VisibilitySelectProps {
  id: string;
  value: Visibility;
  onChange: (next: Visibility) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export function VisibilitySelect({
  id,
  value,
  onChange,
  disabled = false,
  ariaLabel = 'Visibility',
}: VisibilitySelectProps) {
  return (
    <div className={`${styles.wrapper} ${styles[value]}`}>
      <span className={styles.icon} aria-hidden="true">
        {value === 'private' && <Lock size={13} />}
        {value === 'friends' && <Users size={13} />}
        {value === 'link' && <Link2 size={13} />}
      </span>
      <select
        id={id}
        className={styles.select}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value as Visibility)}
      >
        <option value="private">Private</option>
        <option value="friends">Friends</option>
        <option value="link">Anyone with link</option>
      </select>
    </div>
  );
}
