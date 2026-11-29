import { Database, Lock, Network, Radar, Shield, Terminal } from 'lucide-react';
import type { TopicIconKey } from '../types/models';

interface TopicIconProps {
  icon?: TopicIconKey;
  topicName?: string;
  size?: number;
  className?: string;
}

/**
 * Resolves a security/tech icon key with backward-compatible fallback
 * for existing stored topics created before the icon field existed.
 */
export function resolveTopicIconKey(
  icon?: TopicIconKey,
  topicName?: string,
): TopicIconKey {
  if (icon) {
    return icon;
  }
  const lower = (topicName ?? '').toLowerCase();
  if (lower.includes('cribl') || lower.includes('stream') || lower.includes('net')) {
    return 'network';
  }
  if (lower.includes('splunk') || lower.includes('log') || lower.includes('search')) {
    return 'radar';
  }
  if (lower.includes('sentinel') || lower.includes('endpoint') || lower.includes('iam')) {
    return 'lock';
  }
  if (lower.includes('bash') || lower.includes('linux') || lower.includes('cli')) {
    return 'terminal';
  }
  if (lower.includes('sql') || lower.includes('data')) {
    return 'database';
  }
  return 'shield';
}

export function TopicIcon({
  icon,
  topicName,
  size = 16,
  className,
}: TopicIconProps) {
  const key = resolveTopicIconKey(icon, topicName);

  switch (key) {
    case 'network':
      return <Network size={size} className={className} aria-hidden="true" />;
    case 'radar':
      return <Radar size={size} className={className} aria-hidden="true" />;
    case 'lock':
      return <Lock size={size} className={className} aria-hidden="true" />;
    case 'terminal':
      return <Terminal size={size} className={className} aria-hidden="true" />;
    case 'database':
      return <Database size={size} className={className} aria-hidden="true" />;
    case 'shield':
    default:
      return <Shield size={size} className={className} aria-hidden="true" />;
  }
}
