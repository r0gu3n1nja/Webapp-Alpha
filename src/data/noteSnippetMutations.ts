import type { DataEnvelope, Note, Snippet, User, Visibility } from '../types/models';
import { normalizeSnippetLanguage } from '../utils/snippetLanguages';
import { normalizeTags } from '../utils/tags';

import type { CreateNoteInput, CreateSnippetInput } from './store';

export function newNote(owner: User, input: CreateNoteInput): Note {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    title: input.title.trim() || 'Untitled note',
    contentMd: input.contentMd ?? '',
    tags: input.tags ? normalizeTags(input.tags) : [],
    topicId: input.topicId,
    pageId: input.pageId,
    createdAt: now,
    updatedAt: now,
  };
}

export function newSnippet(owner: User, input: CreateSnippetInput): Snippet {
  const now = new Date().toISOString();
  const visibility = input.visibility ?? 'private';
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    visibility,
    shareToken: visibility === 'link' ? crypto.randomUUID() : undefined,
    title: input.title.trim() || 'Untitled snippet',
    language: normalizeSnippetLanguage(input.language ?? 'plaintext'),
    code: input.code ?? '',
    description: input.description ?? '',
    tags: input.tags ? normalizeTags(input.tags) : [],
    topicId: input.topicId,
    createdAt: now,
    updatedAt: now,
  };
}

export interface UpdateNotePatch {
  title?: string;
  contentMd?: string;
  tags?: string[];
  topicId?: string | null;
  pageId?: string | null;
}

export interface UpdateSnippetPatch {
  title?: string;
  language?: string;
  code?: string;
  description?: string;
  tags?: string[];
  topicId?: string | null;
  visibility?: Visibility;
}

export function applyUpdateNote(
  envelope: DataEnvelope,
  noteId: string,
  patch: UpdateNotePatch,
): { nextEnvelope: DataEnvelope; updated: Note } {
  const existing = envelope.notes.find((item) => item.id === noteId);
  if (!existing) {
    throw new Error('Note not found.');
  }

  const nextTopicId =
    patch.topicId === null
      ? undefined
      : patch.topicId !== undefined
        ? patch.topicId
        : existing.topicId;

  let nextPageId =
    patch.pageId === null
      ? undefined
      : patch.pageId !== undefined
        ? patch.pageId
        : existing.pageId;

  // If topic changed or cleared, ensure pageId still belongs to the selected topic
  if (patch.topicId !== undefined && patch.pageId === undefined) {
    if (!nextTopicId) {
      nextPageId = undefined;
    } else if (nextPageId) {
      const pageMatchesTopic = envelope.pages.some(
        (page) => page.id === nextPageId && page.topicId === nextTopicId,
      );
      if (!pageMatchesTopic) {
        nextPageId = undefined;
      }
    }
  }

  const updated: Note = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() || 'Untitled note' : existing.title,
    contentMd: patch.contentMd !== undefined ? patch.contentMd : existing.contentMd,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags,
    topicId: nextTopicId,
    pageId: nextPageId,
    updatedAt: new Date().toISOString(),
  };

  return {
    updated,
    nextEnvelope: {
      ...envelope,
      notes: envelope.notes.map((item) => (item.id === noteId ? updated : item)),
    },
  };
}

export function applyDeleteNote(envelope: DataEnvelope, noteId: string): DataEnvelope {
  return {
    ...envelope,
    notes: envelope.notes.filter((item) => item.id !== noteId),
  };
}

export function applyUpdateSnippet(
  envelope: DataEnvelope,
  snippetId: string,
  patch: UpdateSnippetPatch,
): { nextEnvelope: DataEnvelope; updated: Snippet } {
  const existing = envelope.snippets.find((item) => item.id === snippetId);
  if (!existing) {
    throw new Error('Snippet not found.');
  }

  const nextVisibility = patch.visibility ?? existing.visibility;
  const shareToken =
    nextVisibility === 'link'
      ? existing.shareToken ?? crypto.randomUUID()
      : undefined;

  const nextTopicId =
    patch.topicId === null
      ? undefined
      : patch.topicId !== undefined
        ? patch.topicId
        : existing.topicId;

  const updated: Snippet = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() || 'Untitled snippet' : existing.title,
    language:
      patch.language !== undefined
        ? normalizeSnippetLanguage(patch.language)
        : existing.language,
    code: patch.code !== undefined ? patch.code : existing.code,
    description: patch.description !== undefined ? patch.description : existing.description,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags,
    topicId: nextTopicId,
    visibility: nextVisibility,
    shareToken,
    updatedAt: new Date().toISOString(),
  };

  return {
    updated,
    nextEnvelope: {
      ...envelope,
      snippets: envelope.snippets.map((item) => (item.id === snippetId ? updated : item)),
    },
  };
}

export function applyDeleteSnippet(envelope: DataEnvelope, snippetId: string): DataEnvelope {
  return {
    ...envelope,
    snippets: envelope.snippets.filter((item) => item.id !== snippetId),
  };
}
