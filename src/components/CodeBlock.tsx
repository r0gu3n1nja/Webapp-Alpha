import { Check, Copy } from 'lucide-react';
import { Highlight, Prism, themes } from 'prism-react-renderer';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useToast } from '../context/ToastContext';
import styles from './CodeBlock.module.css';

interface CodeBlockProps {
  code: string;
  language?: string;
  extraAction?: ReactNode;
}

const LANGUAGE_ALIASES: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  conf: 'ini',
  py: 'python',
  ps1: 'powershell',
  ts: 'typescript',
  js: 'javascript',
  md: 'markdown',
};

function resolvePrismLanguage(rawLanguage: string): string | null {
  const cleaned = rawLanguage.trim().toLowerCase();
  if (!cleaned || cleaned === 'plaintext' || cleaned === 'text' || cleaned === 'txt') {
    return null;
  }
  const mapped = LANGUAGE_ALIASES[cleaned] ?? cleaned;
  return Object.prototype.hasOwnProperty.call(Prism.languages, mapped) ? mapped : null;
}

export function CodeBlock({ code, language = 'plaintext', extraAction }: CodeBlockProps) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const trimmedCode = code.replace(/\n$/, '');
  const displayLang = language.trim() || 'plaintext';
  const prismLang = resolvePrismLanguage(displayLang);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trimmedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Clipboard access was blocked by the browser.', 'error');
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.header}>
        <span className={styles.lang}>{displayLang}</span>
        <div className={styles.headerActions}>
          {extraAction}
          <button
            type="button"
            className={styles.copyButton}
            onClick={() => void handleCopy()}
            aria-label={copied ? 'Code copied' : 'Copy code'}
          >
            {copied ? (
              <>
                <Check size={13} aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={13} aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {prismLang ? (
        <Highlight theme={themes.nightOwl} code={trimmedCode} language={prismLang}>
          {({ tokens, getLineProps, getTokenProps }) => (
            <pre className={styles.pre}>
              <code className={styles.code}>
                {tokens.map((line, lineIndex) => (
                  <div key={lineIndex} {...getLineProps({ line })} className={styles.line}>
                    {line.map((token, tokenIndex) => (
                      <span key={tokenIndex} {...getTokenProps({ token })} />
                    ))}
                  </div>
                ))}
              </code>
            </pre>
          )}
        </Highlight>
      ) : (
        <pre className={styles.pre}>
          <code className={styles.codePlain}>{trimmedCode}</code>
        </pre>
      )}
    </div>
  );
}
