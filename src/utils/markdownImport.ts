export interface ParsedMarkdownPage {
  title: string;
  contentMd: string;
}

export interface ParsedMarkdownImport {
  description: string;
  pages: ParsedMarkdownPage[];
}

/**
 * Splits a Markdown document into ordered pages at each top-level `## ` heading.
 * Tracks fenced code blocks (``` or ~~~) so comments inside code blocks are never split.
 * Text before the first `## ` becomes the topic description (stripping a leading `# ` title if present).
 */
export function parseMarkdownIntoPages(rawMarkdown: string): ParsedMarkdownImport {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  const preambleLines: string[] = [];
  const pages: Array<{ title: string; bodyLines: string[] }> = [];

  let activeFence: '`' | '~' | null = null;
  let currentPage: { title: string; bodyLines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trimStart();

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const marker = trimmed[0] as '`' | '~';
      if (activeFence === null) {
        activeFence = marker;
      } else if (activeFence === marker) {
        activeFence = null;
      }
      if (currentPage) {
        currentPage.bodyLines.push(line);
      } else {
        preambleLines.push(line);
      }
      continue;
    }

    if (activeFence === null && /^##\s+\S/.test(line)) {
      const headingTitle = line.replace(/^##\s+/, '').trim();
      currentPage = { title: headingTitle, bodyLines: [] };
      pages.push(currentPage);
      continue;
    }

    if (currentPage) {
      currentPage.bodyLines.push(line);
    } else {
      preambleLines.push(line);
    }
  }

  // Strip an optional top-level "# Topic Name" heading from the preamble description.
  const cleanedPreamble = preambleLines
    .filter((line, index) => !(index === 0 && /^#\s+/.test(line.trim())))
    .join('\n')
    .trim();

  return {
    description: cleanedPreamble,
    pages: pages.map((page) => ({
      title: page.title,
      contentMd: page.bodyLines.join('\n').trim(),
    })),
  };
}
