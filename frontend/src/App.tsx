import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppLayout } from './layouts/AppLayout';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { LandingPage } from './pages/Landing/LandingPage';
import { LoginPage } from './pages/Auth/LoginPage';
import { OnboardingPage } from './pages/Onboarding/OnboardingPage';
import { InitialAssessmentPage } from './pages/Onboarding/InitialAssessmentPage';
import { WelcomePage } from './pages/Onboarding/WelcomePage';
import { DashboardPage } from './pages/Dashboard/DashboardPage';
import { RoadmapPage } from './pages/Learning/RoadmapPage';
import { LessonClassroomPage } from './pages/Learning/LessonClassroomPage';
import { SpeakingLabPage } from './pages/SpeakingLab/SpeakingLabPage';
import { AITutorPage } from './pages/Learning/AITutorPage';
import { ListeningLabPage } from './pages/ListeningLab/ListeningLabPage';
import { WritingLabPage } from './pages/WritingLab/WritingLabPage';
import { VocabularyPage } from './pages/Vocabulary/VocabularyPage';
import { ConversationRoomPage } from './pages/ConversationRoom/ConversationRoomPage';
import { ProgressPage } from './pages/Progress/ProgressPage';
import { AchievementsPage } from './pages/Achievements/AchievementsPage';
import { ProfilePage } from './pages/Profile/ProfilePage';
import { SettingsPage } from './pages/Profile/SettingsPage';
import { AdminPage } from './pages/Admin/AdminPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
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
                  <Route path="/ai-tutor" element={<AITutorPage />} />
                  <Route path="/listening-lab" element={<ListeningLabPage />} />
                  <Route path="/writing-lab" element={<WritingLabPage />} />
                  <Route path="/vocabulary" element={<VocabularyPage />} />
                  <Route path="/conversation-room" element={<ConversationRoomPage />} />
                  <Route path="/progress" element={<ProgressPage />} />
                  <Route path="/achievements" element={<AchievementsPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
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
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
