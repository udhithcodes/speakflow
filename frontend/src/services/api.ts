import axios, { AxiosError } from 'axios';
import type {
  Achievement,
  AISession,
  AssessmentQuestion,
  AuthMeResponse,
  ConversationRoom,
  CourseRoadmap,
  DashboardData,
  IntegrationStatus,
  LessonDetail,
  ListeningExercise,
  ProgressReport,
  RoomMessage,
  SpeakingRecording,
  UserPreference,
  UserProfile,
  VocabularyItem,
  VoiceMessage,
  WritingSubmission,
} from '../types/api';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

let cachedCsrfToken: string | null = null;

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const method = (config.method || 'get').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrf = readCookie('speakflow_csrf') || cachedCsrfToken;
    if (csrf) {
      config.headers.set('X-CSRF-Token', csrf);
    }
  }
  return config;
});

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (err instanceof AxiosError) {
    const data = err.response?.data as
      | { error?: { message?: string; code?: string }; detail?: string }
      | undefined;
    if (data?.error?.message) return data.error.message;
    if (typeof data?.detail === 'string') return data.detail;
    if (err.message) return err.message;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export function extractErrorCode(err: unknown): string | null {
  if (err instanceof AxiosError) {
    const data = err.response?.data as { error?: { code?: string } } | undefined;
    return data?.error?.code || null;
  }
  return null;
}

export const speakflowApi = {
  getGoogleLoginUrl: () => `${API_BASE_URL}/auth/google/login`,
  getIntegrationStatus: async () =>
    (await apiClient.get<IntegrationStatus>('/integrations/status')).data,
  getMe: async () => {
    const data = (await apiClient.get<AuthMeResponse>('/auth/me')).data;
    if (data.csrf_token) {
      cachedCsrfToken = data.csrf_token;
    }
    return data;
  },
  logout: async () => {
    const res = (await apiClient.post('/auth/logout')).data;
    cachedCsrfToken = null;
    return res;
  },
  deleteAccount: async () => {
    const res = (await apiClient.delete('/auth/account')).data;
    cachedCsrfToken = null;
    return res;
  },

  saveOnboardingPersonal: async (payload: {
    display_name: string;
    age_range?: string;
    country: string;
    city?: string;
  }) => (await apiClient.put<UserProfile>('/users/onboarding/personal', payload)).data,

  saveOnboardingLearning: async (payload: {
    current_level: string;
    learning_goal: string;
    preferred_explanation_language: string;
    daily_study_minutes: number;
    focus_skill: string;
  }) => (await apiClient.put<UserProfile>('/users/onboarding/learning', payload)).data,

  completeOnboarding: async () =>
    (await apiClient.post<AuthMeResponse>('/users/onboarding/complete')).data,

  updateProfile: async (payload: Partial<UserProfile>) =>
    (await apiClient.patch<UserProfile>('/users/profile', payload)).data,

  updatePreferences: async (payload: Partial<UserPreference>) =>
    (await apiClient.patch<UserPreference>('/users/preferences', payload)).data,

  getInitialAssessment: async () =>
    (await apiClient.get<AssessmentQuestion[]>('/assessments/initial')).data,

  submitInitialAssessment: async (payload: {
    answers: Array<{ question_id: string; selected_answer: string }>;
    short_speaking_response: string;
    self_reported_confidence: number;
  }) => (await apiClient.post('/assessments/initial', payload)).data,

  getDashboard: async () =>
    (await apiClient.get<DashboardData>('/progress/dashboard')).data,

  getProgressReport: async () =>
    (await apiClient.get<ProgressReport>('/progress/report')).data,

  getAchievements: async () =>
    (await apiClient.get<Achievement[]>('/progress/achievements')).data,

  getRoadmap: async () =>
    (await apiClient.get<CourseRoadmap>('/courses/roadmap')).data,

  getLesson: async (dayNumber: number) =>
    (await apiClient.get<LessonDetail>(`/lessons/${dayNumber}`)).data,

  submitLessonActivity: async (
    dayNumber: number,
    payload: { activity_id?: string; activity_type: string; user_response: Record<string, unknown> }
  ) => (await apiClient.post(`/lessons/${dayNumber}/activities`, payload)).data,

  completeLesson: async (
    dayNumber: number,
    payload: {
      time_spent_seconds: number;
      quiz_answers: Array<{ question_id: string; selected_answer: string }>;
    }
  ) => (await apiClient.post(`/lessons/${dayNumber}/complete`, payload)).data,

  listVocabulary: async (params?: { difficulty?: string; search?: string }) =>
    (await apiClient.get<VocabularyItem[]>('/courses/vocabulary', { params })).data,

  reviewVocabulary: async (vocabularyId: string, mastery_status: string) =>
    (
      await apiClient.post<VocabularyItem>(`/courses/vocabulary/${vocabularyId}/review`, {
        mastery_status,
      })
    ).data,

  listSpeakingRecordings: async () =>
    (await apiClient.get<SpeakingRecording[]>('/speaking/recordings')).data,

  uploadSpeakingRecording: async (formData: FormData) =>
    (await apiClient.post<SpeakingRecording>('/speaking/recordings', formData)).data,

  evaluateSpeakingRecording: async (recordingId: string, transcript?: string) =>
    (
      await apiClient.post<SpeakingRecording>(`/speaking/recordings/${recordingId}/evaluate`, {
        transcript,
      })
    ).data,

  deleteSpeakingRecording: async (recordingId: string) =>
    (await apiClient.delete(`/speaking/recordings/${recordingId}`)).data,

  listListeningExercises: async (difficulty?: string) =>
    (
      await apiClient.get<ListeningExercise[]>('/listening/exercises', {
        params: difficulty ? { difficulty } : undefined,
      })
    ).data,

  submitListeningAttempt: async (
    exerciseId: string,
    payload: {
      answers: Array<{ question_index: number; selected_answer: string }>;
      playback_speed: number;
      replay_count: number;
    }
  ) => (await apiClient.post(`/listening/exercises/${exerciseId}/attempt`, payload)).data,

  listWritingSubmissions: async () =>
    (await apiClient.get<WritingSubmission[]>('/writing/submissions')).data,

  submitWriting: async (payload: {
    lesson_id?: string;
    submission_type: 'sentence' | 'paragraph' | 'daily_exercise';
    prompt: string;
    original_text: string;
  }) => (await apiClient.post<WritingSubmission>('/writing/submissions', payload)).data,

  deleteWritingSubmission: async (submissionId: string) =>
    (await apiClient.delete(`/writing/submissions/${submissionId}`)).data,

  listAISessions: async () =>
    (await apiClient.get<AISession[]>('/ai-tutor/sessions')).data,

  createAISession: async (payload: {
    lesson_id?: string;
    mode: 'tutor' | 'speaking_practice' | 'roleplay' | 'interview';
    topic: string;
  }) => (await apiClient.post<AISession>('/ai-tutor/sessions', payload)).data,

  sendTutorMessage: async (sessionId: string, content: string) =>
    (await apiClient.post<AISession>(`/ai-tutor/sessions/${sessionId}/messages`, { content })).data,

  listRooms: async () => (await apiClient.get<ConversationRoom[]>('/rooms')).data,
  createRoom: async (payload: {
    title: string;
    topic: string;
    room_type: 'one_to_one' | 'group';
    difficulty_level: 'beginner' | 'intermediate' | 'advanced';
    max_participants: number;
  }) => (await apiClient.post<ConversationRoom>('/rooms', payload)).data,
  joinRoom: async (roomId: string) => (await apiClient.post(`/rooms/${roomId}/join`)).data,
  leaveRoom: async (roomId: string) => (await apiClient.post(`/rooms/${roomId}/leave`)).data,
  listRoomMessages: async (roomId: string) =>
    (await apiClient.get<RoomMessage[]>(`/rooms/${roomId}/messages`)).data,
  postRoomMessage: async (roomId: string, content: string) =>
    (await apiClient.post<RoomMessage>(`/rooms/${roomId}/messages`, { content })).data,
  listVoiceMessages: async (roomId: string) =>
    (await apiClient.get<VoiceMessage[]>(`/rooms/${roomId}/voice-messages`)).data,
  uploadVoiceMessage: async (roomId: string, formData: FormData) =>
    (await apiClient.post<VoiceMessage>(`/rooms/${roomId}/voice-messages`, formData)).data,
  reportUser: async (payload: {
    reported_user_id: string;
    room_id?: string;
    message_id?: string;
    reason: string;
    details?: string;
  }) => (await apiClient.post('/rooms/report', payload)).data,
  blockUser: async (blocked_user_id: string) =>
    (await apiClient.post('/rooms/block', { blocked_user_id })).data,

  getAdminOverview: async () => (await apiClient.get('/admin/overview')).data,
  getAdminUsers: async (search?: string) =>
    (
      await apiClient.get('/admin/users', {
        params: search ? { search } : undefined,
      })
    ).data,
  getAdminReports: async () => (await apiClient.get('/admin/reports')).data,
  updateAdminReport: async (reportId: string, status: string) =>
    (await apiClient.patch(`/admin/reports/${reportId}`, { status })).data,
};
