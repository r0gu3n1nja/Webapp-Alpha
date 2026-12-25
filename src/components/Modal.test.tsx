// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

function Demo({ autoFocus = false }: { autoFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(false);
  const [showOpener, setShowOpener] = useState(true);
  const [text, setText] = useState('');
  return (
    <main id="main" tabIndex={-1}>
      {showOpener ? <button id="open" onClick={() => setOpen(true)} /> : null}
      {/* Inline onClose on purpose: a new function per render must not disturb the focus. */}
      <Modal open={open} title="Outer" onClose={() => setOpen(false)}>
        <button id="delete" onClick={() => setShowOpener(false)} />
        <input id="field" autoFocus={autoFocus} value={text} onChange={(event) => setText(event.target.value)} />
        <button id="more" onClick={() => setInner(true)} />
        <button disabled />
      </Modal>
      <Modal open={inner} title="Inner" onClose={() => setInner(false)}>
        <input id="inner-field" autoFocus />
      </Modal>
    </main>
  );
}

const render = (autoFocus?: boolean) => act(async () => root.render(<Demo autoFocus={autoFocus} />));
const el = (id: string) => document.getElementById(id)!;
const dialogs = () => [...document.querySelectorAll('[role="dialog"]')];
const click = (id: string) =>
  act(async () => {
    el(id).focus();
    el(id).click();
  });
const press = (key: string, shiftKey = false) =>
  act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('Modal focus', () => {
  it('moves to the dialog itself without an autoFocus field, and back to the opener on Escape', async () => {
    await render();
    await click('open');
    expect(document.activeElement).toBe(dialogs()[0]);
    await press('Escape');
    expect(dialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(el('open'));
  });

  it('starts in the autoFocus field, stays there while typing, and still returns to the opener', async () => {
    await render(true);
    await click('open');
    expect(document.activeElement).toBe(el('field'));
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el('field'), 'abc');
      el('field').dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.activeElement).toBe(el('field'));
    await press('Escape');
    expect(document.activeElement).toBe(el('open'));
  });

  it('keeps Tab and Shift+Tab inside, also when focus was lost to the page', async () => {
    await render();
    await click('open');
    const close = document.querySelector('[aria-label="Close dialog"]')!;
    await press('Tab', true); // from the dialog itself
    expect(document.activeElement).toBe(el('more')); // the disabled button after it is skipped
    await press('Tab');
    expect(document.activeElement).toBe(close);
    await press('Tab', true);
    expect(document.activeElement).toBe(el('more'));
    await act(async () => (document.activeElement as HTMLElement).blur());
    await press('Tab');
    expect(document.activeElement).toBe(close);
  });

  it('gives Escape and Tab to the top dialog only, and unwinds the focus one by one', async () => {
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    await render();
    await click('open');
    await click('more');
    expect(document.activeElement).toBe(el('inner-field'));
    await press('Tab');
    expect(dialogs()[1].contains(document.activeElement)).toBe(true);
    behind.mockClear();
    await press('Escape');
    expect(dialogs()).toHaveLength(1);
    expect(document.activeElement).toBe(el('more'));
    await press('Escape');
    expect(dialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(el('open'));
    expect(behind).not.toHaveBeenCalled();
    window.removeEventListener('keydown', behind);
  });

  it('returns to the opener when the backdrop is pressed', async () => {
    await render();
    await click('open');
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    await act(async () => dialogs()[0].parentElement!.dispatchEvent(press));
    expect(dialogs()).toHaveLength(0);
    expect(press.defaultPrevented).toBe(true); // else the browser would then focus #main
    expect(document.activeElement).toBe(el('open'));
  });

  it('falls back to the main region when the opener is gone', async () => {
    await render();
    await click('open');
    await click('delete');
    await press('Escape');
    expect(document.activeElement).toBe(el('main'));
  });
});
