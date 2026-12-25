// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PREFS_STORAGE_KEY } from '../data/envelope';

const script = readFileSync('public/theme.js', 'utf8');

/** Runs the real public/theme.js with this stored value and device setting. */
function load(stored: string | null, deviceDark: boolean, storageBlocked = false) {
  document.documentElement.removeAttribute('data-theme');
  const device = Object.assign(new EventTarget(), { matches: deviceDark });
  const matchMedia = (query: string) => {
    expect(query).toBe('(prefers-color-scheme: dark)');
    return device;
  };
  const localStorage = {
    getItem(key: string) {
      if (storageBlocked) throw new Error('blocked');
      return key === PREFS_STORAGE_KEY ? stored : null;
    },
  };
  new Function('window', 'document', 'localStorage', script)({ matchMedia }, document, localStorage);
  return {
    theme: () => document.documentElement.getAttribute('data-theme'),
    setDevice(dark: boolean) {
      device.matches = dark;
      device.dispatchEvent(new Event('change'));
    },
  };
}

const prefs = (theme: unknown) => JSON.stringify({ theme, sidebarCollapsed: true });

describe('public/theme.js', () => {
  it.each([
    ['light', 'light'],
    ['dark', 'dark'],
    ['blueprint', 'light'],
    ['cyber-lab', 'dark'],
    ['terminal', 'dark'],
  ])('maps the saved theme %s to %s, whatever the device says', (saved, expected) => {
    expect(load(prefs(saved), true).theme()).toBe(expected);
    expect(load(prefs(saved), false).theme()).toBe(expected);
  });

  it.each([
    ['nothing saved', null],
    ['invalid JSON', '{not json'],
    ['null', 'null'],
    ['no theme among the prefs', '{"sidebarCollapsed":true}'],
    ['an unknown theme', prefs('neon')],
    ['an Object.prototype name', prefs('constructor')],
    ['a theme that is not text', prefs(1)],
  ])('follows the device with %s', (_name, stored) => {
    expect(load(stored, false).theme()).toBe('light');
    expect(load(stored, true).theme()).toBe('dark');
  });

  it('follows the device when storage is blocked', () => {
    expect(load(null, true, true).theme()).toBe('dark');
  });

  it('follows a live device change only while nothing is saved', () => {
    const unsaved = load(null, false);
    unsaved.setDevice(true);
    expect(unsaved.theme()).toBe('dark');
    unsaved.setDevice(false);
    expect(unsaved.theme()).toBe('light');

    const saved = load(prefs('light'), false);
    saved.setDevice(true);
    expect(saved.theme()).toBe('light');
  });
});
