/**
 * Matches GFM task list items at any nesting depth, supporting both bullet (-, *, +)
 * and numbered (1., 2)) list markers, including items nested inside blockquotes (>).
 */
const TASK_ITEM_PATTERN = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\](?:\s|$).*)$/;

/**
 * Toggles the GFM task checkbox at the given 1-based Markdown source line number.
 * Line numbers come directly from the remark/hast AST node position so nested lists,
 * numbered task items, and fenced code blocks never cause index drift.
 */
export function toggleTaskAtLine(markdown: string, lineNumber: number): string {
  if (!Number.isInteger(lineNumber) || lineNumber < 1) {
    return markdown;
  }

  const lineEnding = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  const targetIndex = lineNumber - 1;

  if (targetIndex < 0 || targetIndex >= lines.length) {
    return markdown;
  }

  const currentLine = lines[targetIndex];
  const match = TASK_ITEM_PATTERN.exec(currentLine);
  if (!match) {
    return markdown;
  }

  const [, prefix, stateChar, suffix] = match;
  const nextState = stateChar === ' ' ? 'x' : ' ';
  lines[targetIndex] = `${prefix}${nextState}${suffix}`;

  return lines.join(lineEnding);
}
