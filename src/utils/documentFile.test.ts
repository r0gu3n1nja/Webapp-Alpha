// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readDocumentFile } from './documentFile';

const read = (name: string, content: BlobPart, accept: 'any' | 'html' = 'any') => readDocumentFile(new File([content], name), accept);
const title = async (md: string) => (await read('my-file.md', md)).title;
const html = (content: string) => read('page.html', content);
const warnings = async (content: string, name = 'page.html') => (await read(name, content)).warnings;
const loads = (what: string) => [`This file loads ${what} from elsewhere. Those parts won't show.`];
const LOCAL_IMAGES = ["This file points to images on your computer. Those images won't show."];
const TOO_LARGE = 'This file is too large. Markdown files can be up to 1 MB and HTML files up to 5 MB.';
const MB = 1024 * 1024;

describe('which files', () => {
  it.each([['a.md', 'markdown'], ['a.MARKDOWN', 'markdown'], ['a.b.HTML', 'html'], ['a.htm', 'html']])('takes %s as %s', async (name, format) => {
    expect((await read(name, 'x')).format).toBe(format);
  });

  it.each(['a.pdf', 'md', 'html', 'a.md.txt', 'a.xhtml', ''])('refuses "%s"', async (name) => {
    await expect(read(name, 'x')).rejects.toThrow('Only Markdown or HTML files can be added.');
  });

  it('takes only HTML when replacing an HTML file', async () => {
    await expect(read('a.md', 'x', 'html')).rejects.toThrow('Only an HTML file');
    expect((await read('a.html', 'x', 'html')).format).toBe('html');
  });

  it('checks the size before reading', async () => {
    const sized = (name: string, size: number) =>
      Object.assign(Object.defineProperty(new File([], name), 'size', { value: size }), {
        arrayBuffer: () => Promise.reject(new Error('was read')),
      });
    await expect(readDocumentFile(sized('a.md', MB + 1), 'any')).rejects.toThrow(TOO_LARGE);
    await expect(readDocumentFile(sized('a.html', 5 * MB + 1), 'any')).rejects.toThrow(TOO_LARGE);
    await expect(readDocumentFile(sized('a.md', MB), 'any')).rejects.toThrow("couldn't be read");
    await expect(readDocumentFile(sized('a.html', 5 * MB), 'any')).rejects.toThrow("couldn't be read");
  });

  it('refuses bytes that are not UTF-8, and null characters', async () => {
    await expect(read('a.md', new Uint8Array([0x63, 0xe9, 0x20]))).rejects.toThrow('UTF-8');
    await expect(read('a.html', 'a\0b')).rejects.toThrow('null character');
  });

  it.each(['a.md', 'a.html'])('keeps the source of %s exactly', async (name) => {
    const source = '\uFEFF<!DOCTYPE html>\r\n<title>T</title>\r\n\r\nüñ 😀 \t\r';
    expect((await read(name, source)).source).toBe(source);
  });
});

describe('title', () => {
  it.each([
    ['first heading', 'Intro\n\n# One\n\n# Two', 'One'],
    ['byte order mark', '\uFEFF# One', 'One'],
    ['Windows line ends', 'a\r\n# One\r\nb', 'One'],
    ['trailing marks', '# One ##  ', 'One'],
    ['C# kept', '# Learn C#', 'Learn C#'],
    ['inline markup', '# The **bold** _[link](http://x.y)_ and `<iframe>` \\*', 'The bold link and <iframe> *'],
    ['number kept', '# 1. Start', '1. Start'],
    ['fenced code', '```sh\n# not this\n```\n# This', 'This'],
    ['longer fence', '````\n```\n# not this\n````\n# This', 'This'],
    ['tilde fence', '~~~\n```\n# not this\n~~~\n# This', 'This'],
    ['fence in a list', '- ```sh\n  # not this\n  ```\n\n# This', 'This'],
    ['front matter', '---\ntitle: x\n# comment\n---\n# This', 'This'],
    ['a rule is not front matter', '---\n# This', 'This'],
    ['no heading', '## Second level\n#hashtag', 'my-file'],
    ['empty heading', '# \n\ntext', 'my-file'],
  ])('%s', async (_name, md, expected) => expect(await title(md)).toBe(expected));

  it('reads <title>, otherwise the file name', async () => {
    expect((await html('<title>\n  A &amp;\n B </title>')).title).toBe('A & B');
    expect((await html('\uFEFF<!DOCTYPE html><title>A</title>')).title).toBe('A');
    expect((await html('<h1>x</h1><svg><title>icon</title></svg>')).title).toBe('page');
  });

  it('cuts at 200 characters without splitting an emoji', async () => {
    expect(await title(`# ${'a'.repeat(300)}`)).toBe('a'.repeat(200));
    expect(await title(`# ${'a'.repeat(199)}😀`)).toBe('a'.repeat(199));
    expect(await title(`# ${'a'.repeat(195)}👨‍👩‍👧 b`)).toBe('a'.repeat(195));
  });
});

describe('search text', () => {
  const text = async (body: string) => (await html(body)).searchText;

  it('separates blocks, not inline elements', async () => {
    expect(await text('<p>a</p><p>b</p>c<br>d')).toBe('a b c d');
    expect(await text('<b>s</b>ource <span>co</span><span>de</span>')).toBe('source code');
    expect(await text('<table><tr><td>1<td>2</table>\n\n  x\t y')).toBe('1 2 x y');
  });

  it('leaves out what is not shown', async () => {
    expect(
      await text(
        '<head><title>T</title><style>s{}</style></head><body>a<script>js()</script><style>p{}</style><template>t</template><noscript>n</noscript><div hidden>h <p>i</p></div><p hidden></p><!-- c -->b',
      ),
    ).toBe('a b');
    expect(await text('\uFEFF<!DOCTYPE html><title>T</title><p>a')).toBe('a');
  });

  it('stops soon after the most the search keeps', async () => {
    const length = (await text('<p>word</p>'.repeat(200_000))).length;
    expect(length).toBeGreaterThanOrEqual(400_000);
    expect(length).toBeLessThan(410_000);
  });

  it('survives deep nesting', async () => {
    expect(await text(`${'<span>'.repeat(8_000)}deep${'</span>'.repeat(8_000)}<p>after`)).toBe('deep after');
  }, 30_000);

  it('runs nothing in the file', async () => {
    const attack = '<script>window.hit = 1</script><img src="data:," onerror="window.hit = 1"><svg onload="window.hit = 1"></svg>';
    expect(await text(`${attack}ok`)).toBe('ok');
    expect((window as { hit?: number }).hit).toBeUndefined();
  });
});

describe('HTML that loads from elsewhere', () => {
  it.each([
    ['scripts', '<script src="https://cdn.x/a.js"></script>'],
    ['scripts', '<link rel="modulepreload" href="a.js">'],
    ['styles', '<link rel="Stylesheet" href="style.css">'],
    ['styles', '<style>@import "a.css";</style>'],
    ['styles', '<style>/* x */ @IMPORT URL( //x/a.css );</style>'],
    ['images', '<img src="img/a.png">'],
    ['images', '<img srcset="data:image/png;base64,AA 1x, b.png 2x">'],
    ['images', '<img srcset="data:image/png;base64,AA, b.png 2x">'],
    ['images', '<picture><source srcset="/b.webp"></picture>'],
    ['images', '<input type="IMAGE" src="a.png">'],
    ['images', '<video poster="a.png"></video>'],
    ['images', '<audio src="a.mp3"></audio>'],
    ['images', '<iframe src="https://x.y"></iframe>'],
    ['images', '<object data="a.svg"></object>'],
    ['images', '<svg><image xlink:href="a.png"/></svg>'],
    ['images', '<svg><use href="icons.svg#a"/></svg>'],
    ['images', '<link rel="shortcut icon" href="/favicon.ico">'],
    ['images', '<p style="background: url(a.png)">'],
    ['images', '<style>@font-face{src:url(data:,)} p{background:url("a.png")}</style>'],
    ['fonts', "<style>@font-face{font-family:x;src:url('a.woff2') format('woff2')}</style>"],
    ['fonts', '<link rel="preload" as="font" href="a.woff2">'],
    ['scripts, styles and fonts', '<script src="a.js"></script><link rel="stylesheet" href="a.css"><style>@font-face{src:url(a.woff)}</style>'],
    ['images', '<p style="background: url() , url(a.png)">'],
    ['images', '<img srcset="about:blank 1x, b.png 2x">'],
  ])('%s: %s', async (what, source) => expect(await warnings(source)).toEqual(loads(what)));

  it.each([
    '<style>a{background:url()} b{background:url( )} c{background:url("")} d{background:url(\'\')} @import ""; @import url();</style>',
    '<style>a{background:url(about:blank)} b{background:url("about:blank")}</style>',
    '<iframe src="about:blank"></iframe><img src=" About:blank" srcset="about:blank 1x">',
  ])('says nothing about an empty address or about:blank: %s', async (source) => expect(await warnings(source)).toEqual([]));

  it('says nothing about a self-contained file', async () => {
    expect(
      await warnings(`<!DOCTYPE html><html><head><base href="https://x.y/"><link rel="canonical" href="https://x.y"><link rel="preconnect" href="https://x.y">
        <link rel="icon" href="data:image/svg+xml,<svg/>"><meta property="og:image" content="https://x.y/a.png">
        <style>@namespace svg url(http://www.w3.org/2000/svg); /* url(a.png) @import "a" */ @import url("data:text/css,");
          @font-face{src:url("data:font/woff2;base64,AA)")} p::before{content:"url(a.png) \\"url(b.png)\\\\"} a{fill:url(#g);background:url( 'data:image/png;base64,AA' )}</style>
        <script>const url = "https://x.y/a.js"; fetch(url)</script><script src="data:text/javascript,1"></script></head>
        <body><a href="https://x.y/a.png">link</a><a href="other.html">x</a><img src=" data:image/png;base64,AA" srcset="data:image/png;base64,AA 1x, data:image/png;base64,BB 2x">
        <img src=""><svg><use href="#a"/><a href="https://x.y">s</a></svg><p style="background:url(data:image/png;base64,AA)">&lt;img src="a.png"&gt;</p>
        <noscript><img src="https://x.y/pixel.gif"></noscript><template><img src="a.png"></template></body></html>`),
    ).toEqual([]);
  });
});

describe('Markdown with images on the computer', () => {
  const MEDIA = 'media:00000000-0000-4000-8000-000000000001.webp';
  it.each([
    '![a](img/a.png)',
    'text ![a [b] \\] c](<my image.png> "t")',
    '[![a](a.png)](https://x.y)',
    '![a](file:///C:/a.png)',
    '![a](media:nope.webp)',
    '![a][Ref]\n\n[ref]: a.png',
    '![Ref][]\n\n[ref]: <a.png> "t"',
    '![ref]\n\n[ref]: a.png',
    'a stray ` tick\n\n![a](a.png) and ` one more',
    '- item\n\n    ![a](a.png)',
    '```\ncode\n```\n![a](a.png)',
  ])('warns: %s', async (md) => expect(await warnings(md, 'a.md')).toEqual(LOCAL_IMAGES));

  it.each([
    `![a](https://x.y/a.png) ![b](HTTP://x.y/b.png) ![c](data:image/png;base64,AA) ![d](${MEDIA})`,
    '![a][r]\n\n[r]: https://x.y/a.png',
    '![no such reference][r] and ![this]',
    '[link](a.png) and \\![a](a.png)',
    '```\n![a](a.png)\n```',
    'code `![a](a.png)` and ``x ` ![a](a.png)``',
    'text\n\n    ![a](a.png)\n\n    ![b](b.png)',
    '![]()',
  ])('says nothing: %s', async (md) => expect(await warnings(md, 'a.md')).toEqual([]));
});

// Far above the normal time (well under a second for each), far below what a slow pattern takes.
describe('large files stay fast', () => {
  const LIMIT_MS = 10_000;
  const timed = async (name: string, content: string) => {
    const start = performance.now();
    const result = await read(name, content);
    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
    return result;
  };
  const data = `data:image/png;base64,${'iVBORw0KGgo'.repeat(90_000)}`;

  it('5 MB of data: URLs', async () => {
    const file = `<title>Big</title><style>@font-face{src:url(${data})} p{background:url("${data}")}</style><img src="${data}"><img srcset="${data} 1x, ${data} 2x"><p>end`;
    expect(file.length).toBeGreaterThan(4.9 * MB - 200_000);
    expect(await timed('a.html', file)).toMatchObject({ title: 'Big', searchText: 'end', warnings: [] });
  }, 30_000);

  it.each([
    ['one data: image', `# T\n\n![a](${data})`],
    ['open brackets', '!['.repeat(500_000)],
    ['backticks', '` `` '.repeat(200_000)],
    ['spaces', `# T${' '.repeat(1_000_000)}x`],
    ['quote marks', '> '.repeat(500_000)],
  ])('1 MB of Markdown: %s', async (_name, md) => {
    await timed('a.md', md);
  }, 30_000);

  it.each([
    ['quotes', `<style>${'"\\'.repeat(1_000_000)}</style>`],
    ['open url', `<style>${'url( '.repeat(900_000)}</style>`],
    ['srcset', `<img srcset="${', '.repeat(2_000_000)}">`],
  ])('hostile HTML: %s', async (_name, source) => {
    await timed('a.html', source);
  }, 30_000);
});
