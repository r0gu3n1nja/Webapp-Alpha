import type { Base, Page, Topic, Viewer, Visibility } from '../types/models';

const VISIBILITY_RANK: Record<Visibility, number> = {
  private: 0,
  friends: 1,
  link: 2,
};

/**
 * Returns the stricter of two visibility settings (private < friends < link).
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
 * Checks whether a viewer can edit an item. Friends and anonymous viewers are always read-only.
 */
export function canEdit(viewer: Viewer, item: Base): boolean {
  if (!viewer || viewer.role !== 'owner') {
    return false;
  }
  return item.ownerId === viewer.id;
}

/**
 * Checks whether a viewer can view a standalone item (Topic, Note, Snippet, Whiteboard)
 * when browsing the application (not via a public share token).
 */
export function canView(viewer: Viewer, item: Base): boolean {
  if (!viewer) {
    return false;
  }
  if (viewer.role === 'owner' && item.ownerId === viewer.id) {
    return true;
  }
  if (viewer.role === 'friend') {
    return item.visibility === 'friends' || item.visibility === 'link';
  }
  return false;
}

/**
 * Checks whether a viewer can view a Page, enforcing strict parent topic inheritance.
 */
export function canViewPage(viewer: Viewer, page: Page, topic: Topic | undefined): boolean {
  if (!viewer || !topic) {
    return false;
  }
  if (viewer.role === 'owner' && page.ownerId === viewer.id && topic.ownerId === viewer.id) {
    return true;
  }
  if (viewer.role === 'friend') {
    const effective = getEffectivePageVisibility(page, topic);
    return effective === 'friends' || effective === 'link';
  }
  return false;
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
 * A link share on a page inside a private or friends-only topic does not open.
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
 * Both Owner and signed-in Friends may track their own per-user completion progress
 * on pages they are permitted to view. Anonymous viewers cannot persist progress.
 */
export function canTrackProgress(
  viewer: Viewer,
  page: Page,
  topic: Topic | undefined,
): boolean {
  return viewer !== null && canViewPage(viewer, page, topic);
}
