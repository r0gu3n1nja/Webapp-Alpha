import { AlertTriangle, ArrowLeftRight, Lightbulb } from 'lucide-react';
import { Children, createContext, isValidElement, useContext, useEffect, useMemo, useState } from 'react';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import type { Components, ExtraProps } from 'react-markdown';
import { Link } from 'react-router-dom';
import remarkGfm from 'remark-gfm';
import type { InternalLinkResolver } from '../hooks/useInternalLinkResolver';
import { readMediaSrc } from '../data/media';
import { readItemBlock } from '../utils/itemBlock';
import { remarkBrToBreak } from '../utils/markdownBreaks';
import { CodeBlock } from './CodeBlock';
import { ItemEmbed } from './ItemEmbed';
import type { EmbedSource } from './ItemEmbed';
import styles from './MarkdownRenderer.module.css';

interface MarkdownRendererProps {
  content: string;
  emptyPlaceholder?: string;
  resolveInternalLink?: InternalLinkResolver;
  /** Renders snippet/board blocks; without it they show as plain links. */
  embedSource?: EmbedSource;
  /** URLs for stored images (`media:<name>`); without it, or when it gives nothing, they show as unavailable. */
  mediaSource?: (name: string) => Promise<string | undefined>;
}

/** react-markdown drops unknown schemes; let well-formed `media:` references through to the img component. */
const urlTransform = (url: string) => (readMediaSrc(url) ? url : defaultUrlTransform(url));

function MediaImage({ name, alt, source }: { name: string; alt: string; source?: (name: string) => Promise<string | undefined> }) {
  const [url, setUrl] = useState<string | null | undefined>(source ? undefined : null);
  useEffect(() => {
    let live = true;
    setUrl(source ? undefined : null);
    void source?.(name).then((next) => live && setUrl(next ?? null));
    return () => {
      live = false;
    };
  }, [name, source]);
  if (url) {
    return <img src={url} alt={alt} className={styles.image} loading="lazy" />;
  }
  return (
    <span className={styles.imagePlaceholder} role="img" aria-label={alt || 'Image'} aria-busy={url === undefined}>
      {url === undefined ? 'Loading image…' : `Image unavailable${alt ? `: ${alt}` : ''}`}
    </span>
  );
}

type CalloutKind = 'tip' | 'warning' | 'analogy';

interface DetectedCallout {
  kind: CalloutKind;
  label: string;
  body: ReactNode;
}

const EmbedContext = createContext<{ resolve: InternalLinkResolver; source: EmbedSource } | null>(null);

type ParagraphProps = ComponentProps<'p'> & ExtraProps;

/** A paragraph, or a snippet/board block when it holds only `[snippet](/snippets/<id> "embed")` and the like. */
function Paragraph({ node, children }: ParagraphProps) {
  const embeds = useContext(EmbedContext);
  const link = node?.children.length === 1 ? node.children[0] : undefined;
  if (embeds && link?.type === 'element' && link.tagName === 'a' && link.children.length === 1 && link.children[0].type === 'text') {
    const { href, title } = link.properties;
    const block = readItemBlock(String(href ?? ''), typeof title === 'string' ? title : null, link.children[0].value);
    if (block) {
      return <ItemEmbed block={block} resolve={embeds.resolve} source={embeds.source} />;
    }
  }
  return <p>{children}</p>;
}

function extractPlainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractPlainText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return '';
}

function detectCallout(children: ReactNode): DetectedCallout | null {
  const nonEmpty = Children.toArray(children).filter(
    (child) => !(typeof child === 'string' && child.trim() === ''),
  );
  if (nonEmpty.length === 0) {
    return null;
  }

  const first = nonEmpty[0];
  if (!isValidElement<{ children?: ReactNode }>(first) || (first.type !== 'p' && first.type !== Paragraph)) {
    return null;
  }

  const paragraphChildren = Children.toArray(first.props.children);
  if (paragraphChildren.length === 0) {
    return null;
  }

  const lead = paragraphChildren[0];
  if (!isValidElement<{ children?: ReactNode }>(lead) || lead.type !== 'strong') {
    return null;
  }

  const rawLabel = extractPlainText(lead.props.children).trim();
  const normalized = rawLabel.toLowerCase();

  let kind: CalloutKind | null = null;
  let label = rawLabel.replace(/:$/, '');

  if (normalized === 'tip:' || normalized === 'tip') {
    kind = 'tip';
    label = 'Tip';
  } else if (normalized === 'warning:' || normalized === 'warning') {
    kind = 'warning';
    label = 'Warning';
  } else if (normalized === 'splunk analogy:' || normalized === 'splunk analogy') {
    kind = 'analogy';
    label = 'Splunk analogy';
  }

  if (!kind) {
    return null;
  }

  const restOfFirst = paragraphChildren.slice(1);
  if (typeof restOfFirst[0] === 'string') {
    restOfFirst[0] = restOfFirst[0].replace(/^\s+/, '');
  }

  const remainingParagraphs = nonEmpty.slice(1);
  const body = (
    <>
      {restOfFirst.length > 0 ? <p>{restOfFirst}</p> : null}
      {remainingParagraphs}
    </>
  );

  return { kind, label, body };
}

function isFencedCodeChild(
  node: ReactNode,
): node is ReactElement<{ className?: string; children?: ReactNode }> {
  return isValidElement<{ className?: string; children?: ReactNode }>(node);
}

export function MarkdownRenderer({
  content,
  emptyPlaceholder = 'No content on this page yet.',
  resolveInternalLink,
  embedSource,
  mediaSource,
}: MarkdownRendererProps) {
  const embeds = useMemo(
    () => (resolveInternalLink && embedSource ? { resolve: resolveInternalLink, source: embedSource } : null),
    [resolveInternalLink, embedSource],
  );
  const components = useMemo<Components>(
    () => ({
      p: Paragraph,

      pre({ children }) {
        const firstChild = Children.toArray(children)[0];
        if (isFencedCodeChild(firstChild)) {
          const className = firstChild.props.className ?? '';
          const langMatch = /language-([^\s]+)/.exec(className);
          const language = langMatch ? langMatch[1] : 'plaintext';
          const codeText = extractPlainText(firstChild.props.children);
          return <CodeBlock code={codeText} language={language} />;
        }
        return <pre className={styles.fallbackPre}>{children}</pre>;
      },

      code({ className, children, ...rest }) {
        const isBlock = Boolean(className && className.includes('language-'));
        if (isBlock) {
          return (
            <code className={className} {...rest}>
              {children}
            </code>
          );
        }
        return (
          <code className={styles.inlineCode} {...rest}>
            {children}
          </code>
        );
      },

      li({ node: _node, children, className, ...rest }) {
        const isTaskItem = Boolean(className && className.includes('task-list-item'));
        const itemClass = isTaskItem
          ? `${className ?? ''} ${styles.taskListItem}`.trim()
          : className;

        return (
          <li className={itemClass} {...rest}>
            {children}
          </li>
        );
      },

      input({ node: _node, type, checked, ...rest }) {
        if (type === 'checkbox') {
          return <input type="checkbox" className={styles.taskCheckbox} checked={Boolean(checked)} disabled readOnly />;
        }
        return <input type={type} checked={checked} {...rest} />;
      },

      blockquote({ children }) {
        const callout = detectCallout(children);
        if (!callout) {
          return <blockquote className={styles.blockquote}>{children}</blockquote>;
        }

        const toneClass =
          callout.kind === 'tip'
            ? styles.calloutTip
            : callout.kind === 'warning'
              ? styles.calloutWarning
              : styles.calloutAnalogy;

        return (
          <aside className={`${styles.callout} ${toneClass}`} aria-label={callout.label}>
            <div className={styles.calloutHeader}>
              {callout.kind === 'tip' && <Lightbulb size={15} aria-hidden="true" />}
              {callout.kind === 'warning' && <AlertTriangle size={15} aria-hidden="true" />}
              {callout.kind === 'analogy' && <ArrowLeftRight size={15} aria-hidden="true" />}
              <span>{callout.label}</span>
            </div>
            <div className={styles.calloutBody}>{callout.body}</div>
          </aside>
        );
      },

      table({ children }) {
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>{children}</table>
          </div>
        );
      },

      img({ src, alt, ...rest }) {
        const media = readMediaSrc(typeof src === 'string' ? src : undefined);
        if (media) {
          return <MediaImage name={media} alt={alt ?? ''} source={mediaSource} />;
        }
        return (
          <img
            src={src}
            alt={alt ?? ''}
            className={styles.image}
            loading="lazy"
            {...rest}
          />
        );
      },

      a({ href, children, ...rest }) {
        if (href && resolveInternalLink) {
          const resolved = resolveInternalLink(href);
          if (resolved) {
            if (!resolved.accessible) {
              return (
                <span className={styles.unavailableLink} aria-disabled="true">
                  {resolved.label}
                </span>
              );
            }
            return (
              <Link to={resolved.to ?? href} className={styles.link}>
                {resolved.label}
              </Link>
            );
          }
        }

        const isExternal = Boolean(href && /^https?:\/\//i.test(href));
        return (
          <a
            href={href}
            className={styles.link}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            {...rest}
          >
            {children}
          </a>
        );
      },
    }),
    [resolveInternalLink, mediaSource],
  );

  if (!content.trim()) {
    return <p className={styles.empty}>{emptyPlaceholder}</p>;
  }

  return (
    <div className={styles.markdown}>
      <EmbedContext.Provider value={embeds}>
        <ReactMarkdown remarkPlugins={[remarkGfm, remarkBrToBreak]} components={components} urlTransform={urlTransform}>
          {content}
        </ReactMarkdown>
      </EmbedContext.Provider>
    </div>
  );
}
