import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { PhasePlaceholder } from '../../components/PhasePlaceholder';

export function SharedPlaceholderPage() {
  const { effectiveViewer, loading } = useAuth();
  const title = isOwner(effectiveViewer) ? 'Shared by me' : 'Shared with me';

  return <PhasePlaceholder title={title} phase={5} loading={loading} />;
}
