// @vitest-environment jsdom
import { commandsCtx, editorViewCtx } from '@milkdown/kit/core';
import type { Editor } from '@milkdown/kit/core';
import { insertHardbreakCommand } from '@milkdown/kit/preset/commonmark';
import { TextSelection } from '@milkdown/kit/prose/state';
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

  describe('hard breaks', () => {
    /** Shift+Enter (the hard-break command) at `pos`, then the Markdown. */
    const shiftEnter = (markdown: string, pos: number) =>
      withEditor(markdown, (editor) =>
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
          ctx.get(commandsCtx).call(insertHardbreakCommand.key);
          return getMarkdown()(ctx);
        }),
      );

    it('Shift+Enter is written as backslash-newline, never as <br />', async () => {
      const out = await shiftEnter('onetwo\n', 4);
      expect(out).toBe('one\\\ntwo\n');
      expect(out).not.toMatch(/<br/i);
    });

    it.each([
      ['a<br />b\n', 'a\\\nb\n'],
      ['a<br>b\n', 'a\\\nb\n'],
      ['a<BR/>b and c<br >d\n', 'a\\\nb and c\\\nd\n'],
      ['- item<br />more\n', '- item\\\n  more\n'],
      ['a  \nb\n', 'a\\\nb\n'],
    ])('stored %j loads as a hard break and is written as %j', async (markdown, expected) => {
      expect(await withEditor(markdown, (editor) => keepsStructure(editor, markdown))).toBe(true);
      const once = await roundTrip(markdown);
      expect(once).toBe(expected);
      expect(await roundTrip(once)).toBe(once);
    });

    it('keeps an empty line (the editor\'s own placeholder), a <br> in a table cell and other HTML as they were', async () => {
      const markdown = 'x\n\n<br />\n\ny <span>z</span>\n\n| h | i |\n| --- | --- |\n| a<br>b | c |\n';
      expect(await withEditor(markdown, (editor) => keepsStructure(editor, markdown))).toBe(true);
      expect(await roundTrip(markdown)).toBe(markdown);
    });
  });
});
