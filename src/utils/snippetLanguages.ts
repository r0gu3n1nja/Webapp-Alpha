export type SnippetLanguage =
  | 'bash'
  | 'yaml'
  | 'json'
  | 'ini'
  | 'python'
  | 'powershell'
  | 'sql'
  | 'spl'
  | 'plaintext';

export interface SnippetLanguageOption {
  value: SnippetLanguage;
  label: string;
}

export const SNIPPET_LANGUAGES: ReadonlyArray<SnippetLanguageOption> = [
  { value: 'bash', label: 'Bash' },
  { value: 'yaml', label: 'YAML' },
  { value: 'json', label: 'JSON' },
  { value: 'ini', label: 'INI / Conf' },
  { value: 'python', label: 'Python' },
  { value: 'powershell', label: 'PowerShell' },
  { value: 'sql', label: 'SQL' },
  { value: 'spl', label: 'Splunk SPL' },
  { value: 'plaintext', label: 'Plain text' },
];

const LANGUAGE_ALIAS_MAP: Record<string, SnippetLanguage> = {
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yaml: 'yaml',
  yml: 'yaml',
  json: 'json',
  jsonc: 'json',
  ini: 'ini',
  conf: 'ini',
  cfg: 'ini',
  properties: 'ini',
  toml: 'ini',
  python: 'python',
  py: 'python',
  powershell: 'powershell',
  ps1: 'powershell',
  pwsh: 'powershell',
  sql: 'sql',
  spl: 'spl',
  splunk: 'spl',
  plaintext: 'plaintext',
  text: 'plaintext',
  txt: 'plaintext',
};

export function normalizeSnippetLanguage(raw: string): SnippetLanguage {
  const cleaned = raw.trim().toLowerCase();
  return LANGUAGE_ALIAS_MAP[cleaned] ?? 'plaintext';
}

export function getSnippetLanguageLabel(raw: string): string {
  const normalized = normalizeSnippetLanguage(raw);
  const found = SNIPPET_LANGUAGES.find((option) => option.value === normalized);
  return found ? found.label : raw || 'Plain text';
}
