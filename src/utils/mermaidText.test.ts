import { describe, expect, it } from 'vitest';
import { isMaybeMermaidText } from './mermaidText';

describe('isMaybeMermaidText', () => {
  it('matches the definitions Excalidraw converts on paste', () => {
    for (const text of [
      'flowchart TD\n A --> B',
      '  graph LR; A-->B',
      'sequenceDiagram\n A->>B: hi',
      '%%{init: {"theme":"dark"}}%%\nflowchart TD\n A --> B',
      'xychart-beta\n title x',
    ]) {
      expect(isMaybeMermaidText(text)).toBe(true);
    }
  });

  it('leaves ordinary text alone', () => {
    for (const text of ['hello world', 'graphic design notes', 'https://example.test', 'my flowchart TD']) {
      expect(isMaybeMermaidText(text)).toBe(false);
    }
  });
});
