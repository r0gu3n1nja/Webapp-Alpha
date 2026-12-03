import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { MarkdownRenderer } from './MarkdownRenderer';

const html = (content: string) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <MarkdownRenderer content={content} />
    </MemoryRouter>,
  );

describe('MarkdownRenderer line breaks', () => {
  it.each(['a<br />b', 'a<br>b', 'a<BR/>b', 'a\\\nb', 'a  \nb'])('%j renders a line break, not tag text', (content) => {
    const out = html(content);
    expect(out).toContain('a<br/>');
    expect(out).not.toContain('&lt;br');
  });

  it('renders the editor\'s empty-line placeholder and <br> in table cells as breaks', () => {
    const out = html('x\n\n<br />\n\ny\n\n| h |\n| --- |\n| a<br>b |\n');
    expect(out).not.toContain('&lt;br');
    expect(out).toMatch(/<p><br\/>\s*<\/p>/);
    expect(out).toMatch(/a<br\/>\s*b/);
  });

  it('still shows other HTML as text (raw HTML stays off)', () => {
    const out = html('a <span onclick="x">b</span> <img src=x onerror=alert(1)>');
    expect(out).not.toContain('<span onclick');
    expect(out).not.toContain('<img');
  });
});
