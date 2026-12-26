import { useAuth } from '../auth/AuthContext';
import { dataStore } from '../data/store';
import type { DocumentSummary, Topic } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export interface LibraryData {
  topics: Topic[];
  /** Newest first. */
  documents: DocumentSummary[];
  /** The document last opened on this device, otherwise the newest; null without documents. */
  current: DocumentSummary | null;
}

/** Topics and the document list, never the documents' contents. `data` stays null until the viewer is known. */
export function useLibraryData() {
  const { effectiveViewer } = useAuth();
  return useAsyncResource<LibraryData | null>(async () => {
    if (!effectiveViewer) {
      return null;
    }
    const [topics, documents, lastId] = await Promise.all([
      dataStore.getTopics(effectiveViewer),
      dataStore.getLibrary(effectiveViewer),
      dataStore.getLastDocumentId().catch(() => null),
    ]);
    return { topics, documents, current: documents.find((item) => item.id === lastId) ?? documents[0] ?? null };
  }, [effectiveViewer]);
}
