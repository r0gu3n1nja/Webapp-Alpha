import type { Base, Page, Topic, Viewer, Visibility } from '../types/models';

const VISIBILITY_RANK: Record<Visibility, number> = {
  private: 0,
  friends: 0, // removed in the link-only model; treated as private until the data migrates
  link: 2,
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
 */
export function getEffectivePageVisibility(page: Page, topic: Topic | undefined): Visibility {
  if (!topic) {
    return 'private';
  }
  return stricterVisibility(topic.visibility, page.visibility);
}

export function isOwner(viewer: Viewer): boolean {
  return viewer !== null && viewer.role === 'owner';
}

/**
 * Checks whether a viewer can edit an item. Anonymous viewers are always read-only.
 */
export function canEdit(viewer: Viewer, item: Base): boolean {
  if (!viewer || viewer.role !== 'owner') {
    return false;
  }
  return item.ownerId === viewer.id;
}

/**
 * Checks whether a viewer can view a standalone item (Topic, Note, Snippet, Whiteboard)
 * when browsing the application (not via a public share token). Only the owning Owner can;
 * everyone else reaches shared items through share links.
 */
export function canView(viewer: Viewer, item: Base): boolean {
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
 * Checks whether an anonymous visitor holding a shareToken can open a Page.
 * A link share on a page inside a non-link topic does not open.
 */
export function canViewPageByShareToken(
  page: Page,
  topic: Topic | undefined,
  shareToken: string,
): boolean {
  if (!shareToken || !topic || page.shareToken !== shareToken) {
    return false;
  }
  return getEffectivePageVisibility(page, topic) === 'link';
}

/**
 * Only the Owner tracks progress, on pages they can view. Anonymous viewers cannot persist progress.
 */
export function canTrackProgress(
  viewer: Viewer,
  page: Page,
  topic: Topic | undefined,
): boolean {
  return viewer !== null && canViewPage(viewer, page, topic);
}
