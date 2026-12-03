// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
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

describe('MarkdownRenderer stored images (media:)', () => {
  const NAME = '00000000-0000-4000-8000-000000000001.webp';
  const OTHER = '00000000-0000-4000-8000-000000000002.webp';

  async function render(content: string, mediaSource?: (name: string) => Promise<string | undefined>) {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <MarkdownRenderer content={content} mediaSource={mediaSource} />
        </MemoryRouter>,
      );
    });
    return { host, unmount: () => act(() => root.unmount()) };
  }

  it('shows a stored image through the source, and "unavailable" for names it refuses', async () => {
    const asked: string[] = [];
    const { host, unmount } = await render(`![Diagram](media:${NAME})\n\n![Secret](media:${OTHER})\n`, async (name) => {
      asked.push(name);
      return name === NAME ? 'https://project.supabase.co/storage/v1/object/sign/media/x?token=t' : undefined;
    });
    expect(asked).toEqual([NAME, OTHER]);
    const imgs = [...host.querySelectorAll('img')];
    expect(imgs.map((img) => [img.getAttribute('src'), img.alt])).toEqual([['https://project.supabase.co/storage/v1/object/sign/media/x?token=t', 'Diagram']]);
    expect(host.textContent).toContain('Image unavailable: Secret');
    expect(host.innerHTML).not.toContain('media:');
    await unmount();
  });

  it('without a source shows a placeholder and requests nothing', async () => {
    const { host, unmount } = await render(`![Diagram](media:${NAME})`);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toBe('Image unavailable: Diagram');
    await unmount();
  });

  it('lets only well-formed media: references through; other unsafe schemes stay blocked', () => {
    const out = html(`![a](media:../../etc.webp) ![b](javascript:alert(1)) ![c](media:${NAME.toUpperCase()})`);
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('media:');
    expect(out).not.toContain('Loading image');
  });
});
