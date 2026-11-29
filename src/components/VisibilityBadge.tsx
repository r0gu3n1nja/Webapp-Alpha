import { Link2, Lock, Users } from 'lucide-react';
import type { Visibility } from '../types/models';
import styles from './VisibilityBadge.module.css';

interface VisibilityBadgeProps {
  visibility: Visibility;
  compact?: boolean;
}

const LABELS: Record<Visibility, string> = {
  private: 'Private',
  friends: 'Friends',
  link: 'Anyone with link',
};

const COMPACT_LABELS: Record<Visibility, string> = {
  private: 'Private',
  friends: 'Friends',
  link: 'Link',
};

export function VisibilityBadge({ visibility, compact = false }: VisibilityBadgeProps) {
  return (
    <span
      className={`${styles.badge} ${styles[visibility]}`}
      title={LABELS[visibility]}
    >
      {visibility === 'private' && <Lock size={12} aria-hidden="true" />}
      {visibility === 'friends' && <Users size={12} aria-hidden="true" />}
      {visibility === 'link' && <Link2 size={12} aria-hidden="true" />}
      <span>{compact ? COMPACT_LABELS[visibility] : LABELS[visibility]}</span>
    </span>
  );
}
