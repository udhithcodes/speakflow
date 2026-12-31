import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppLayout } from './layouts/AppLayout';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { LoadingState } from './components/ui';
import { SpeakFlowBugDropWidget, SpeakFlowErrorBoundary } from './components/BugDropIntegration';
import { LandingPage } from './pages/Landing/LandingPage';
import { LoginPage } from './pages/Auth/LoginPage';
import { DashboardPage } from './pages/Dashboard/DashboardPage';

const OnboardingPage = lazy(() =>
  import('./pages/Onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const InitialAssessmentPage = lazy(() =>
  import('./pages/Onboarding/InitialAssessmentPage').then((m) => ({
    default: m.InitialAssessmentPage,
  }))
);
const WelcomePage = lazy(() =>
  import('./pages/Onboarding/WelcomePage').then((m) => ({ default: m.WelcomePage }))
);
const RoadmapPage = lazy(() =>
  import('./pages/Learning/RoadmapPage').then((m) => ({ default: m.RoadmapPage }))
);
const LessonClassroomPage = lazy(() =>
  import('./pages/Learning/LessonClassroomPage').then((m) => ({ default: m.LessonClassroomPage }))
);
const SpeakingLabPage = lazy(() =>
  import('./pages/SpeakingLab/SpeakingLabPage').then((m) => ({ default: m.SpeakingLabPage }))
);
const ReadAloudPage = lazy(() =>
  import('./pages/ReadingPractice/ReadAloudPage').then((m) => ({ default: m.ReadAloudPage }))
);
const ListeningLabPage = lazy(() =>
  import('./pages/ListeningLab/ListeningLabPage').then((m) => ({ default: m.ListeningLabPage }))
);
const WritingLabPage = lazy(() =>
  import('./pages/WritingLab/WritingLabPage').then((m) => ({ default: m.WritingLabPage }))
);
const VocabularyPage = lazy(() =>
  import('./pages/Vocabulary/VocabularyPage').then((m) => ({ default: m.VocabularyPage }))
);
const MyVocabularyPage = lazy(() =>
  import('./pages/Vocabulary/MyVocabularyPage').then((m) => ({ default: m.MyVocabularyPage }))
);
const ConversationRoomPage = lazy(() =>
  import('./pages/ConversationRoom/ConversationRoomPage').then((m) => ({
    default: m.ConversationRoomPage,
  }))
);
const ProgressPage = lazy(() =>
  import('./pages/Progress/ProgressPage').then((m) => ({ default: m.ProgressPage }))
);
const AchievementsPage = lazy(() =>
  import('./pages/Achievements/AchievementsPage').then((m) => ({ default: m.AchievementsPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/Profile/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/Profile/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const AdminPage = lazy(() =>
  import('./pages/Admin/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const ProctorPage = lazy(() =>
  import('./pages/Proctor/ProctorPage').then((m) => ({ default: m.ProctorPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <SpeakFlowErrorBoundary>
            <BrowserRouter>
              <Suspense fallback={<LoadingState fullscreen label="Opening SpeakFlow view..." />}>
                <Routes>
                {/* Public Routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />

                {/* Onboarding Routes (authenticated, onboarding may be incomplete) */}
                <Route element={<ProtectedRoute requireOnboardingComplete={false} />}>
                  <Route path="/onboarding" element={<OnboardingPage />} />
                  <Route path="/onboarding/assessment" element={<InitialAssessmentPage />} />
                  <Route path="/welcome" element={<WelcomePage />} />
                </Route>

                {/* Main Authenticated Application */}
                <Route element={<ProtectedRoute requireOnboardingComplete />}>
                  <Route element={<AppLayout />}>
                    <Route path="/dashboard" element={<DashboardPage />} />
                    <Route path="/roadmap" element={<RoadmapPage />} />
                    <Route path="/lessons/:dayNumber" element={<LessonClassroomPage />} />
                    <Route path="/speaking-lab" element={<SpeakingLabPage />} />
                    <Route path="/reading-practice" element={<ReadAloudPage />} />
                    <Route path="/listening-lab" element={<ListeningLabPage />} />
                    <Route path="/writing-lab" element={<WritingLabPage />} />
                    <Route path="/vocabulary" element={<VocabularyPage />} />
                    <Route path="/my-vocabulary" element={<MyVocabularyPage />} />
                    <Route path="/conversation-room" element={<ConversationRoomPage />} />
                    <Route path="/progress" element={<ProgressPage />} />
                    <Route path="/achievements" element={<AchievementsPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>

                {/* Proctor & Admin Protected Routes */}
                <Route element={<ProtectedRoute requireOnboardingComplete requireProctor />}>
                  <Route element={<AppLayout />}>
                    <Route path="/proctor" element={<ProctorPage />} />
                  </Route>
                </Route>

                {/* Admin Protected Routes */}
                <Route element={<ProtectedRoute requireOnboardingComplete requireAdmin />}>
                  <Route element={<AppLayout />}>
                    <Route path="/admin" element={<AdminPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Suspense>
            </BrowserRouter>
            <SpeakFlowBugDropWidget />
          </SpeakFlowErrorBoundary>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
