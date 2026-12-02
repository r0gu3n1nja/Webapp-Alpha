// @vitest-environment jsdom
import { editorViewCtx } from '@milkdown/kit/core';
import type { Editor } from '@milkdown/kit/core';
import { getMarkdown } from '@milkdown/kit/utils';
import { describe, expect, it } from 'vitest';
import { createSeedData } from '../../data/seed';
import fixture from './__fixtures__/allBlocks.md?raw';
import { createEditor, keepsStructure } from './milkdownSetup';

async function withEditor<T>(markdown: string, use: (editor: Editor) => T): Promise<T> {
  const root = document.createElement('div');
  document.body.append(root);
  const editor = await createEditor({
    root,
    value: markdown,
    ariaLabel: 'test',
    placeholder: '',
    portals: { show: () => {}, hide: () => {} },
    onChange: () => {},
    onSlash: () => {},
    onSlashKey: () => false,
  });
  try {
    return use(editor);
  } finally {
    await editor.destroy();
    root.remove();
  }
}

const roundTrip = (markdown: string) => withEditor(markdown, (editor) => editor.action(getMarkdown()));

describe('Markdown → editor → Markdown', () => {
  const seed = createSeedData();

  it.each(seed.pages.map((page) => [page.title, page.contentMd]))('seed page "%s" comes back byte for byte', async (_title, markdown) => {
    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it.each([
    ...seed.notes.map((note) => [`note ${note.title}`, note.contentMd]),
    ...seed.snippets.map((snippet) => [`snippet ${snippet.title}`, snippet.description]),
  ])('seed %s keeps its structure and is stable', async (_label, markdown) => {
    const once = await roundTrip(markdown);
    expect(await withEditor(markdown, (editor) => keepsStructure(editor, markdown))).toBe(true);
    expect(await roundTrip(once)).toBe(once);
  });

  it('keeps every block kind: GFM tables with alignment, tasks, callouts, code, links, embeds', async () => {
    const once = await roundTrip(fixture);
    expect(await withEditor(fixture, (editor) => keepsStructure(editor, fixture))).toBe(true);
    expect(await roundTrip(once)).toBe(once);
    expect(once).toContain('| :--- | :---: | ---: | --- |');
    expect(once).toContain('- [x] task two\n  - [ ] nested task');
    expect(once).toContain('```spl\n');
    expect(once).toContain('[snippet](/snippets/s1 "embed")');
    expect(once).toContain('[whiteboard](/boards/b1 "link")');
  });

  it('reads snippet/board links with a mode title as blocks, and leaves other links alone', async () => {
    const markdown = 'Intro\n\n[snippet](/snippets/s1 "embed")\n\n[snippet](/snippets/s2 "other")\n\nSee [snippet](/snippets/s3 "embed") inline.\n';
    const blocks = await withEditor(markdown, (editor) => {
      const found: unknown[] = [];
      editor.action((ctx) => ctx.get(editorViewCtx)).state.doc.descendants((node) => {
        if (node.type.name === 'itemBlock') {
          found.push({ ...node.attrs });
        }
      });
      return found;
    });
    expect(blocks).toEqual([{ kind: 'snippet', id: 's1', mode: 'embed' }]);
    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it('flags content it would restructure so callers open raw Markdown instead', async () => {
    const reference = 'See [the docs][d].\n\n[d]: https://example.com\n';
    expect(await withEditor(reference, (editor) => keepsStructure(editor, reference))).toBe(false);
  });
});
