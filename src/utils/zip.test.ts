import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crc32, zipParts } from './zip';

const bytes = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** Reads names and contents back through the central directory, as unzip does. */
function readZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files: Record<string, string> = {};
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const dataAt = local + 30 + view.getUint16(local + 26, true);
    const data = zip.subarray(dataAt, dataAt + size);
    expect(crc32(data)).toBe(view.getUint32(at + 16, true));
    files[name] = new TextDecoder().decode(data);
    at += 46 + nameLength;
  }
  return files;
}

const hasUnzip = (() => {
  try {
    execFileSync('unzip', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  const entries = [
    { path: 'topics/01-splunk/01-intro.md', data: '# Intro\n\nÜnïcode 学习\n' },
    { path: 'images/a.webp', data: new Uint8Array([0, 1, 2, 255]) },
    { path: 'empty.txt', data: '' },
  ];

  it('writes stored entries that read back byte for byte', () => {
    const files = readZip(bytes(zipParts(entries, new Date(2026, 11, 3, 10, 30))));
    expect(Object.keys(files)).toEqual(['topics/01-splunk/01-intro.md', 'images/a.webp', 'empty.txt']);
    expect(files['topics/01-splunk/01-intro.md']).toBe('# Intro\n\nÜnïcode 学习\n');
  });

  it.skipIf(!hasUnzip)('passes unzip -t', () => {
    const dir = mkdtempSync(join(tmpdir(), 'zip-test-'));
    const file = join(dir, 'out.zip');
    writeFileSync(file, bytes(zipParts(entries)));
    expect(execFileSync('unzip', ['-t', file]).toString()).toContain('No errors detected');
    expect(execFileSync('unzip', ['-p', file, 'topics/01-splunk/01-intro.md']).toString()).toBe('# Intro\n\nÜnïcode 学习\n');
  });
});
