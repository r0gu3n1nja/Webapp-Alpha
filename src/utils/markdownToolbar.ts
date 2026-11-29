export interface TextEditResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Wraps the active selection with inline delimiters (e.g. **bold**, *italic*).
 */
export function applyInlineWrap(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  before: string,
  after: string,
  placeholder: string,
): TextEditResult {
  const selected = value.slice(selectionStart, selectionEnd);
  const inner = selected || placeholder;
  const replacement = `${before}${inner}${after}`;
  const nextValue = value.slice(0, selectionStart) + replacement + value.slice(selectionEnd);

  const innerStart = selectionStart + before.length;
  const innerEnd = innerStart + inner.length;
  return {
    nextValue,
    selectionStart: innerStart,
    selectionEnd: innerEnd,
  };
}

/**
 * Prefixes every line touched by the selection (e.g. "## " for headings or "- [ ] " for checklists).
 */
export function applyLinePrefix(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
  placeholder: string,
): TextEditResult {
  const lineStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const nextNewline = value.indexOf('\n', selectionEnd);
  const lineEnd = nextNewline === -1 ? value.length : nextNewline;

  const block = value.slice(lineStart, lineEnd);
  if (!block.trim()) {
    const replacement = `${prefix}${placeholder}`;
    const nextValue = value.slice(0, lineStart) + replacement + value.slice(lineEnd);
    const start = lineStart + prefix.length;
    return {
      nextValue,
      selectionStart: start,
      selectionEnd: start + placeholder.length,
    };
  }

  const lines = block.split('\n');
  const prefixed = lines.map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`));
  const replacement = prefixed.join('\n');
  const nextValue = value.slice(0, lineStart) + replacement + value.slice(lineEnd);

  return {
    nextValue,
    selectionStart: lineStart,
    selectionEnd: lineStart + replacement.length,
  };
}

/**
 * Inserts a fenced code block around the selected text (or a starter stub).
 */
export function insertCodeBlock(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  language = 'bash',
): TextEditResult {
  const selected = value.slice(selectionStart, selectionEnd);
  const needsLeadingBreak = selectionStart > 0 && value[selectionStart - 1] !== '\n';
  const needsTrailingBreak = selectionEnd < value.length && value[selectionEnd] !== '\n';

  const lead = needsLeadingBreak ? '\n\n' : '';
  const trail = needsTrailingBreak ? '\n\n' : '\n';
  const body = selected || '# command or config';
  const openFence = `\`\`\`${language}\n`;
  const closeFence = '\n```';

  const insertion = `${lead}${openFence}${body}${closeFence}${trail}`;
  const nextValue = value.slice(0, selectionStart) + insertion + value.slice(selectionEnd);

  const bodyStart = selectionStart + lead.length + openFence.length;
  return {
    nextValue,
    selectionStart: bodyStart,
    selectionEnd: bodyStart + body.length,
  };
}

/**
 * Inserts arbitrary Markdown text (such as an image or internal board link) at the cursor.
 */
export function insertMarkdownText(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string,
): TextEditResult {
  const nextValue = value.slice(0, selectionStart) + snippet + value.slice(selectionEnd);
  const caret = selectionStart + snippet.length;
  return {
    nextValue,
    selectionStart: caret,
    selectionEnd: caret,
  };
}
