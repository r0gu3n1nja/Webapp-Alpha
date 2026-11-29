import { Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { PhasePlaceholder } from './components/PhasePlaceholder';
import { AuthErrorScreen } from './features/auth/AuthErrorScreen';
import { SignInPage } from './features/auth/SignInPage';
import { HomePage } from './features/home/HomePage';
import { NotesPage } from './features/notes/NotesPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { PublicSharePage } from './features/sharing/PublicSharePage';
import { SharedPlaceholderPage } from './features/sharing/SharedPlaceholderPage';
import { SnippetsPage } from './features/snippets/SnippetsPage';
import { PageReaderPage } from './features/topics/PageReaderPage';
import { TopicOverviewPage } from './features/topics/TopicOverviewPage';
import { WhiteboardsPlaceholderPage } from './features/whiteboards/WhiteboardsPlaceholderPage';

function AuthGate() {
  const { error } = useAuth();
  return error ? <AuthErrorScreen /> : <Outlet />;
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
      {/* Anonymous public share route — never triggers AuthProvider auto-sign-in */}
      <Route path="/s/:shareToken" element={<PublicSharePage />} />

      <Route element={<AuthenticatedRoutesLayout />}>
        <Route path="/signin" element={<SignInPage />} />

        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/topics/:topicId" element={<TopicOverviewPage />} />
          <Route path="/topics/:topicId/:pageId" element={<PageReaderPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/notes/:id" element={<NotesPage />} />
          <Route path="/snippets" element={<SnippetsPage />} />
          <Route path="/snippets/:id" element={<SnippetsPage />} />
          <Route path="/boards" element={<WhiteboardsPlaceholderPage />} />
          <Route path="/boards/:id" element={<WhiteboardsPlaceholderPage />} />
          <Route path="/shared" element={<SharedPlaceholderPage />} />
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
