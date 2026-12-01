import { describe, expect, it } from 'vitest';
import type { Base, Page, Topic, User, Visibility } from '../types/models';
import {
  canEdit,
  canTrackProgress,
  canView,
  canViewByShareToken,
  canViewPage,
  canViewPageByShareToken,
  getEffectivePageVisibility,
  stricterVisibility,
} from './permissions';

const OWNER: User = { id: 'owner-1', name: 'Owner', email: 'owner@example.test', role: 'owner' };
const OTHER_OWNER: User = { id: 'owner-2', name: 'Other', email: 'other@example.test', role: 'owner' };
const VISIBILITIES: Visibility[] = ['private', 'link'];

function item(visibility: Visibility, shareToken?: string): Base {
  return {
    id: 'item-1',
    ownerId: OWNER.id,
    visibility,
    shareToken,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function topic(visibility: Visibility): Topic {
  return { ...item(visibility), id: 'topic-1', name: 'T', description: '', color: '', order: 0 };
}

function page(visibility: Visibility, shareToken?: string): Page {
  return { ...item(visibility, shareToken), id: 'page-1', topicId: 'topic-1', title: 'P', contentMd: '', order: 0 };
}

describe('stricterVisibility / getEffectivePageVisibility', () => {
  it('picks the stricter value in either order', () => {
    expect(stricterVisibility('link', 'private')).toBe('private');
    expect(stricterVisibility('link', 'link')).toBe('link');
  });

  it('is private when the topic is missing', () => {
    expect(getEffectivePageVisibility(page('link'), undefined)).toBe('private');
  });

  it('is the stricter of topic and page', () => {
    expect(getEffectivePageVisibility(page('link'), topic('private'))).toBe('private');
    expect(getEffectivePageVisibility(page('link'), topic('link'))).toBe('link');
    expect(getEffectivePageVisibility(page('private'), topic('link'))).toBe('private');
  });
});

describe('canView', () => {
  it('lets the owner see all their own items', () => {
    for (const v of VISIBILITIES) expect(canView(OWNER, item(v))).toBe(true);
  });

  it('shows nothing to anonymous viewers', () => {
    for (const v of VISIBILITIES) expect(canView(null, item(v))).toBe(false);
  });

  it('hides another owner’s items', () => {
    expect(canView(OTHER_OWNER, item('link'))).toBe(false);
  });
});

describe('canViewPage', () => {
  it('lets nobody but the owner in, whatever the visibility', () => {
    expect(canViewPage(OTHER_OWNER, page('link'), topic('link'))).toBe(false);
  });

  it('denies everyone when the topic is missing', () => {
    expect(canViewPage(OWNER, page('link'), undefined)).toBe(false);
  });

  it('lets the owner see private pages in private topics', () => {
    expect(canViewPage(OWNER, page('private'), topic('private'))).toBe(true);
  });

  it('denies anonymous viewers', () => {
    expect(canViewPage(null, page('link'), topic('link'))).toBe(false);
  });
});

describe('canEdit', () => {
  it('allows only the owning owner', () => {
    expect(canEdit(OWNER, item('private'))).toBe(true);
    expect(canEdit(OTHER_OWNER, item('private'))).toBe(false);
    expect(canEdit(null, item('link'))).toBe(false);
  });
});

describe('share tokens', () => {
  it('opens a link item only with the matching token', () => {
    expect(canViewByShareToken(item('link', 'tok'), 'tok')).toBe(true);
    expect(canViewByShareToken(item('link', 'tok'), 'other')).toBe(false);
    expect(canViewByShareToken(item('link', 'tok'), '')).toBe(false);
  });

  it('does not open a non-link item even with a stale token', () => {
    expect(canViewByShareToken(item('private', 'tok'), 'tok')).toBe(false);
  });

  it('does not open a link page inside a non-link topic', () => {
    expect(canViewPageByShareToken(page('link', 'tok'), topic('private'), 'tok')).toBe(false);
    expect(canViewPageByShareToken(page('link', 'tok'), topic('link'), 'tok')).toBe(true);
    expect(canViewPageByShareToken(page('link', 'tok'), undefined, 'tok')).toBe(false);
  });
});

describe('canTrackProgress', () => {
  it('is the owner only', () => {
    expect(canTrackProgress(OWNER, page('private'), topic('private'))).toBe(true);
    expect(canTrackProgress(OTHER_OWNER, page('link'), topic('link'))).toBe(false);
    expect(canTrackProgress(null, page('link'), topic('link'))).toBe(false);
  });
});
