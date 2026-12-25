// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ currentUser: { name: 'ada' }, signOut: vi.fn() }) }));
vi.mock('./ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('../features/search/useSearch', () => ({
  SEARCH_MIN_CHARS: 2,
  useSearch: () => ({ results: [], loading: false, error: null, active: false }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it.each(['ctrlKey', 'metaKey'])('search opened with %s+K from an open menu gives focus back to the menu button', async (modifier) => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><AppShell /></MemoryRouter>));
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="Open menu"]')!;
  const press = (key: string, init = {}) =>
    act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    });

  await act(async () => button.click());
  await act(async () => host.querySelector<HTMLElement>('nav a')!.focus());
  await press('k', { [modifier]: true });
  expect(document.activeElement?.id).toBe('quick-search-input');
  expect(host.querySelector('nav a')).toBeNull();
  await press('Escape');
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(button);

  await act(async () => root.unmount());
  host.remove();
});
