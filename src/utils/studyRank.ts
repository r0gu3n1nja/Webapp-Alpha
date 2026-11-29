import type { TopicProgressSummary } from '../types/models';

export interface StudyRank {
  label: string;
  completedPages: number;
  totalPages: number;
}

const RANK_TIERS: ReadonlyArray<{ minCompleted: number; label: string }> = [
  { minCompleted: 8, label: 'SOC Architect' },
  { minCompleted: 5, label: 'Threat Hunter' },
  { minCompleted: 3, label: 'Pipeline Builder' },
  { minCompleted: 1, label: 'Packet Scout' },
  { minCompleted: 0, label: 'Signal Seeker' },
];

/**
 * Computes a grounded study rank solely from real completed pages
 * across topics accessible to the active viewer.
 */
export function computeStudyRank(summaries: TopicProgressSummary[]): StudyRank {
  let completedPages = 0;
  let totalPages = 0;

  for (const summary of summaries) {
    completedPages += summary.completedPages;
    totalPages += summary.totalPages;
  }

  const matched =
    RANK_TIERS.find((tier) => completedPages >= tier.minCompleted) ??
    RANK_TIERS[RANK_TIERS.length - 1];

  return {
    label: matched.label,
    completedPages,
    totalPages,
  };
}
