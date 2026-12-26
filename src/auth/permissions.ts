import type { Base, Page, Topic, Viewer, Visibility } from '../types/models';

const VISIBILITY_RANK: Record<Visibility, number> = {
  private: 0,
  link: 1,
};

/**
 * Returns the stricter of two visibility settings (private < link).
 */
export function stricterVisibility(a: Visibility, b: Visibility): Visibility {
  return VISIBILITY_RANK[a] <= VISIBILITY_RANK[b] ? a : b;
}

/**
 * A page's effective visibility is always the stricter of its parent topic and its own visibility.
 * If a topic is missing or private, the page is effectively private.
 * An HTML page is always private: no share link includes one until documents get their own (v2 step 5).
 */
export function getEffectivePageVisibility(
  page: Pick<Page, 'format' | 'visibility'>,
  topic: Topic | undefined,
): Visibility {
  if (!topic || page.format === 'html') {
    return 'private';
  }
  return stricterVisibility(topic.visibility, page.visibility);
}

/** Signed in, but not the account in app_owner (possible on Supabase before sign-ups are off). */
export class NotOwnerError extends Error {}

export function isOwner(viewer: Viewer): boolean {
  return viewer !== null; // the Owner is the only account; a non-owner never becomes a viewer
}

/**
 * Checks whether a viewer can edit an item. Anonymous viewers are always read-only.
 */
export function canEdit(viewer: Viewer, item: Pick<Base, 'ownerId'>): boolean {
  return viewer !== null && item.ownerId === viewer.id;
}

/**
 * Checks whether a viewer can view a standalone item (Topic, Note, Snippet, Whiteboard)
 * when browsing the application (not via a public share token). Only the owning Owner can;
 * everyone else reaches shared items through share links.
 */
export function canView(viewer: Viewer, item: Pick<Base, 'ownerId'>): boolean {
  return canEdit(viewer, item);
}

/**
 * Checks whether a viewer can view a Page, enforcing strict parent topic inheritance.
 */
export function canViewPage(viewer: Viewer, page: Page, topic: Topic | undefined): boolean {
  return topic !== undefined && canEdit(viewer, page) && canEdit(viewer, topic);
}

/**
 * Checks whether an anonymous visitor holding a shareToken can open a standalone item.
 */
export function canViewByShareToken(item: Base, shareToken: string): boolean {
  return (
    Boolean(shareToken) &&
    item.visibility === 'link' &&
    item.shareToken === shareToken
  );
}

/**
 * Only the Owner tracks progress, on Markdown pages they can view. Anonymous viewers cannot persist progress.
 */
export function canTrackProgress(
  viewer: Viewer,
  page: Page,
  topic: Topic | undefined,
): boolean {
  return viewer !== null && page.format !== 'html' && canViewPage(viewer, page, topic);
}
