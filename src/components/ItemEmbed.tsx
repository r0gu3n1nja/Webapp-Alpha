import { Code2, PenTool } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAsyncResource } from '../hooks/useAsyncResource';
import type { InternalLinkResolver } from '../hooks/useInternalLinkResolver';
import { itemBlockHref } from '../utils/itemBlock';
import type { ItemBlock } from '../utils/itemBlock';
import { BoardPreview } from './BoardPreview';
import { CodeBlock } from './CodeBlock';
import styles from './ItemEmbed.module.css';

/** Where embed contents come from: the Owner's store in the app, the share bundle on /s/:token. */
export interface EmbedSource {
  /** Re-fetch when the store changes (app) or not (share pages). */
  live: boolean;
  snippet(id: string): Promise<{ language: string; code: string } | null>;
  board(id: string): Promise<{ scene: unknown } | null>;
}

interface ItemEmbedProps {
  block: ItemBlock;
  /** The only access gate: the item shows only if this resolves it as accessible. */
  resolve: InternalLinkResolver;
  source: EmbedSource;
}

export function ItemEmbed({ block, resolve, source }: ItemEmbedProps) {
  const href = itemBlockHref(block);
  const link = resolve(href);
  if (!link?.accessible) {
    return (
      <p className={styles.unavailable} aria-disabled="true">
        {link?.label}
      </p>
    );
  }

  const Icon = block.kind === 'snippet' ? Code2 : PenTool;
  const header = (
    <Link to={link.to ?? href} className={styles.titleLink}>
      <Icon size={14} aria-hidden="true" />
      <span>{link.label}</span>
    </Link>
  );

  if (block.mode === 'link') {
    return <p className={styles.linkRow}>{header}</p>;
  }
  return (
    <figure className={styles.embed}>
      <figcaption className={styles.caption}>{header}</figcaption>
      <EmbedBody block={block} title={link.label} source={source} />
    </figure>
  );
}

function EmbedBody({ block, title, source }: { block: ItemBlock; title: string; source: EmbedSource }) {
  const { data, loading } = useAsyncResource<{ language: string; code: string } | { scene: unknown } | null>(
    () => (block.kind === 'snippet' ? source.snippet(block.id) : source.board(block.id)),
    [block.kind, block.id, source],
    source.live,
  );
  if (!data) {
    return <p className={styles.muted}>{loading ? 'Loading…' : 'Not available.'}</p>;
  }
  return 'code' in data ? (
    <CodeBlock code={data.code} language={data.language} />
  ) : (
    <BoardPreview scene={data.scene} title={title} />
  );
}
