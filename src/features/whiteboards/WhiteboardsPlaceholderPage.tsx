import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { PhasePlaceholder } from '../../components/PhasePlaceholder';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';

export function WhiteboardsPlaceholderPage() {
  const { id } = useParams<{ id?: string }>();
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource<boolean>(
    async () => {
      if (!id) {
        return true;
      }
      const board = await dataStore.getWhiteboard(effectiveViewer, id);
      return board !== null;
    },
    [effectiveViewer, id],
  );

  const loading = authLoading || resource.loading;
  const unavailable = Boolean(id) && !loading && !resource.error && resource.data !== true;

  return (
    <PhasePlaceholder
      title={id ? 'Whiteboard canvas' : 'Whiteboards'}
      phase={4}
      loading={loading}
      error={resource.error}
      unavailable={unavailable}
    />
  );
}
