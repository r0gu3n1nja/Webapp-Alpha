// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { BoardOverlay } from './BoardOverlay';

vi.mock('../whiteboards/WhiteboardPage', () => ({ WhiteboardPage: () => <textarea id="board-text" /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('makes the page behind inert, leaves Tab and Escape to the board, and undoes it on close', async () => {
  document.body.innerHTML = '<div id="root"><div id="shell"><main id="main"></main></div></div>';
  const shell = document.getElementById('shell')!;
  const root = createRoot(document.getElementById('main')!);
  const onClose = vi.fn();
  await act(async () => root.render(<BoardOverlay boardId="b1" onClose={onClose} />));

  const overlay = document.querySelector('[role="dialog"]')!;
  expect(shell.hasAttribute('inert')).toBe(true);
  expect(shell.contains(overlay)).toBe(false);
  expect(document.activeElement).toBe(overlay);

  const field = document.getElementById('board-text')!;
  field.focus();
  for (const key of ['Tab', 'Escape']) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    await act(async () => field.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(field);
  }
  expect(onClose).not.toHaveBeenCalled();

  await act(async () => root.render(null));
  expect(shell.hasAttribute('inert')).toBe(false);
  await act(async () => root.unmount());
});
