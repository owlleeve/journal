import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { ProtectedOwnerRoute } from '@/components/ProtectedOwnerRoute';
import { LandingPage } from '@/pages/LandingPage';
import { ArchivePage } from '@/pages/ArchivePage';
import { EntryDetailPage } from '@/pages/EntryDetailPage';
import { WritePage } from '@/pages/WritePage';
import { EditPage } from '@/pages/EditPage';
import { InsightsPage } from '@/pages/InsightsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { LoginPage } from '@/pages/LoginPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/archive" element={<ArchivePage />} />
            <Route path="/entry/:slug" element={<EntryDetailPage />} />
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/write"
              element={
                <ProtectedOwnerRoute>
                  <WritePage />
                </ProtectedOwnerRoute>
              }
            />
            <Route
              path="/edit/:id"
              element={
                <ProtectedOwnerRoute>
                  <EditPage />
                </ProtectedOwnerRoute>
              }
            />
            <Route
              path="/insights"
              element={
                <ProtectedOwnerRoute>
                  <InsightsPage />
                </ProtectedOwnerRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedOwnerRoute>
                  <SettingsPage />
                </ProtectedOwnerRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
