import { MATCH_END, MATCH_START } from '../../data/search';

/** An excerpt with its matches in <mark>; split as text, never parsed as HTML. */
export function SearchExcerpt({ text, className }: { text: string; className?: string }) {
  const parts = text.split(MATCH_START);
  return (
    <span className={className}>
      {parts[0]}
      {parts.slice(1).map((part, index) => {
        const end = part.indexOf(MATCH_END);
        return end < 0 ? (
          <span key={index}>{part}</span>
        ) : (
          <span key={index}>
            <mark>{part.slice(0, end)}</mark>
            {part.slice(end + 1)}
          </span>
        );
      })}
    </span>
  );
}
