import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { PhasePlaceholder } from './components/PhasePlaceholder';
import { AuthErrorScreen } from './features/auth/AuthErrorScreen';
import { SignInPage } from './features/auth/SignInPage';

// Route-level splitting keeps Markdown, Prism and the editors out of the initial bundle.
const PublicSharePage = lazy(() =>
  import('./features/sharing/PublicSharePage').then((m) => ({ default: m.PublicSharePage })),
);
const LibraryPage = lazy(() =>
  import('./features/library/LibraryPage').then((m) => ({ default: m.LibraryPage })),
);
const NotesPage = lazy(() => import('./features/notes/NotesPage').then((m) => ({ default: m.NotesPage })));
const PageReaderPage = lazy(() =>
  import('./features/topics/PageReaderPage').then((m) => ({ default: m.PageReaderPage })),
);
const SearchPage = lazy(() => import('./features/search/SearchPage').then((m) => ({ default: m.SearchPage })));
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const SnippetsPage = lazy(() =>
  import('./features/snippets/SnippetsPage').then((m) => ({ default: m.SnippetsPage })),
);
const WhiteboardPage = lazy(() =>
  import('./features/whiteboards/WhiteboardPage').then((m) => ({ default: m.WhiteboardPage })),
);
const WhiteboardsListPage = lazy(() =>
  import('./features/whiteboards/WhiteboardsListPage').then((m) => ({ default: m.WhiteboardsListPage })),
);
const TopicOverviewPage = lazy(() =>
  import('./features/topics/TopicOverviewPage').then((m) => ({ default: m.TopicOverviewPage })),
);
const UploadPage = lazy(() => import('./features/upload/UploadPage').then((m) => ({ default: m.UploadPage })));

function AuthGate() {
  const { error, noAccess, loading, currentUser } = useAuth();
  const { pathname } = useLocation();
  if (error || noAccess) {
    return <AuthErrorScreen />;
  }
  if (!loading && !currentUser && pathname !== '/signin') {
    return <Navigate to="/signin" replace />;
  }
  return <Outlet />;
}

function AuthenticatedRoutesLayout() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Anonymous share views: outside AuthProvider, so no sign-in and no owner reads */}
      <Route
        path="/s/:token/*"
        element={
          <Suspense fallback={null}>
            <PublicSharePage />
          </Suspense>
        }
      />

      <Route element={<AuthenticatedRoutesLayout />}>
        <Route path="/signin" element={<SignInPage />} />

        <Route element={<AppShell />}>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/topics/:topicId" element={<TopicOverviewPage />} />
          <Route path="/topics/:topicId/:pageId" element={<PageReaderPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/notes/:id" element={<NotesPage />} />
          <Route path="/snippets" element={<SnippetsPage />} />
          <Route path="/snippets/:id" element={<SnippetsPage />} />
          <Route path="/boards" element={<WhiteboardsListPage />} />
          <Route path="/boards/:id" element={<WhiteboardPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route
            path="*"
            element={<PhasePlaceholder title="Not available" phase={1} unavailable />}
          />
        </Route>
      </Route>
    </Routes>
  );
}
