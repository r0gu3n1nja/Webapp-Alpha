// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from './TopBar';

const signOut = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ currentUser: { name: 'ada' }, signOut }) }));
vi.mock('./ThemeToggle', () => ({ ThemeToggle: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

function Path() {
  return <output>{useLocation().pathname}</output>;
}

beforeEach(async () => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/notes/1']}>
        <TopBar onOpenSearch={() => {}} />
        <Path />
      </MemoryRouter>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  signOut.mockClear();
});

const button = () => host.querySelector<HTMLButtonElement>('button[aria-label="Open menu"]')!;
const items = () => [...host.querySelectorAll<HTMLElement>('nav a')];
const click = (el: HTMLElement) => act(async () => el.click());
const isOpen = () => button().getAttribute('aria-expanded') === 'true' && items().length > 0;
const isClosed = () => button().getAttribute('aria-expanded') === 'false' && items().length === 0;

describe('top bar menu', () => {
  it('opens from the button, showing the sections with the current one marked', async () => {
    expect(isClosed()).toBe(true);
    expect(button().textContent).toBe('A');
    await click(button());
    expect(isOpen()).toBe(true);
    expect(document.getElementById(button().getAttribute('aria-controls')!)?.contains(items()[0])).toBe(true);
    expect(items().map((el) => [el.textContent, el.getAttribute('aria-current')])).toEqual([
      ['Notes', 'page'],
      ['Snippets', null],
      ['Boards', null],
      ['Settings', null],
    ]);
    await click(button());
    expect(isClosed()).toBe(true);
  });

  it('closes with Escape, returns focus to the button and hides that Escape from the page behind', async () => {
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    await click(button());
    await act(async () => items()[1].focus());
    expect(isOpen()).toBe(true);
    await act(async () => {
      items()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    window.removeEventListener('keydown', behind);
    expect(isClosed()).toBe(true);
    expect(document.activeElement).toBe(button());
    expect(behind).not.toHaveBeenCalled();
  });

  it('closes after choosing an item', async () => {
    await click(button());
    await click(items()[2]);
    expect(isClosed()).toBe(true);
    expect(host.querySelector('output')?.textContent).toBe('/boards');
  });

  it('closes when focus or a press lands outside', async () => {
    await click(button());
    await act(async () => host.querySelector<HTMLElement>('a')!.focus());
    expect(isClosed()).toBe(true);
    await click(button());
    await act(async () => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(isClosed()).toBe(true);
  });

  it('signs out', async () => {
    await click(button());
    await click([...host.querySelectorAll('button')].find((el) => el.textContent === 'Sign out')!);
    expect(signOut).toHaveBeenCalledOnce();
    expect(isClosed()).toBe(true);
  });
});

it('links to the upload screen by name, also when only the icon shows', async () => {
  const upload = host.querySelector<HTMLAnchorElement>('a[aria-label="Upload"]')!;
  await click(upload);
  expect(host.querySelector('output')?.textContent).toBe('/upload');
});
