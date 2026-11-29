// shortcut: mirrors isMaybeMermaidDefinition in @excalidraw/excalidraw 0.18.1 (not exported); recheck on upgrade.
const CHART_TYPES = [
  'flowchart', 'graph', 'sequenceDiagram', 'classDiagram', 'stateDiagram', 'stateDiagram-v2',
  'erDiagram', 'journey', 'gantt', 'pie', 'quadrantChart', 'requirementDiagram', 'gitGraph',
  'C4Context', 'mindmap', 'timeline', 'zenuml', 'sankey', 'xychart', 'block',
];
const MERMAID_START = new RegExp(
  `^(?:%%{.*?}%%[\\s\\n]*)?\\b(?:${CHART_TYPES.map((type) => `\\s*${type}(-beta)?`).join('|')})\\b`,
);

/** True for text Excalidraw would convert from Mermaid into a diagram when pasted. */
export function isMaybeMermaidText(text: string): boolean {
  return MERMAID_START.test(text.trim());
}
