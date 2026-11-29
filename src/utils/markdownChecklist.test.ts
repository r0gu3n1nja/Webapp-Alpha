import { describe, expect, it } from 'vitest';
import { toggleTaskAtLine } from './markdownChecklist';

describe('toggleTaskAtLine', () => {
  it('checks and unchecks a task on the given 1-based line', () => {
    const md = '# List\n- [ ] one\n- [x] two';
    expect(toggleTaskAtLine(md, 2)).toBe('# List\n- [x] one\n- [x] two');
    expect(toggleTaskAtLine(md, 3)).toBe('# List\n- [ ] one\n- [ ] two');
  });

  it('handles nested, numbered, other bullets and blockquoted tasks', () => {
    expect(toggleTaskAtLine('- a\n  - [ ] nested', 2)).toBe('- a\n  - [x] nested');
    expect(toggleTaskAtLine('1. [ ] first', 1)).toBe('1. [x] first');
    expect(toggleTaskAtLine('2) [X] second', 1)).toBe('2) [ ] second');
    expect(toggleTaskAtLine('* [ ] star', 1)).toBe('* [x] star');
    expect(toggleTaskAtLine('> - [ ] quoted', 1)).toBe('> - [x] quoted');
  });

  it('leaves non-task lines and out-of-range lines unchanged', () => {
    const md = 'plain [ ] text\n- not a task';
    expect(toggleTaskAtLine(md, 1)).toBe(md);
    expect(toggleTaskAtLine(md, 2)).toBe(md);
    expect(toggleTaskAtLine(md, 0)).toBe(md);
    expect(toggleTaskAtLine(md, 99)).toBe(md);
    expect(toggleTaskAtLine(md, 1.5)).toBe(md);
  });

  it('keeps CRLF line endings', () => {
    expect(toggleTaskAtLine('- [ ] a\r\n- [ ] b', 2)).toBe('- [ ] a\r\n- [x] b');
  });

  it('only touches the checkbox, not the item text', () => {
    expect(toggleTaskAtLine('- [ ] keep [ ] this', 1)).toBe('- [x] keep [ ] this');
  });
});
