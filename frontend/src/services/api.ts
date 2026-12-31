import axios, { AxiosError } from 'axios';
import type {
  Achievement,
  AssessmentQuestion,
  AuthMeResponse,
  ConversationRoom,
  CourseRoadmap,
  DailyWordsResponse,
  DashboardData,
  HandwrittenNote,
  IntegrationStatus,
  LessonDetail,
  LessonReflection,
  ListeningExercise,
  MyDictionaryResponse,
  ProctorStudentProgress,
  ProctorWeeklySession,
  ProctorWeeklyTest,
  ProgressReport,
  ReadAloudOverview,
  ReadAloudSentence,
  RoomMessage,
  SpeakingRecording,
  TranslationPracticeResult,
  TranslationQuizQuestion,
  TypingResult,
  UserDictionaryWord,
  UserPreference,
  UserProfile,
  VocabularyItem,
  VoiceMessage,
  WeeklyTestClipMeta,
  WeeklyTestOverview,
  WritingSubmission,
} from '../types/api';

const isLocalHostname =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const configuredApiUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
const isLocalConfiguredUrl =
  configuredApiUrl.includes('localhost') || configuredApiUrl.includes('127.0.0.1');

export const API_BASE_URL =
  configuredApiUrl && (isLocalHostname || !isLocalConfiguredUrl)
    ? configuredApiUrl.replace(/\/+$/, '')
    : isLocalHostname
      ? 'http://localhost:8000/api/v1'
      : '/api/v1';

export const BACKEND_ORIGIN = API_BASE_URL.startsWith('/')
  ? typeof window !== 'undefined'
    ? window.location.origin
    : ''
  : API_BASE_URL.replace(/\/api\/v1\/?$/, '');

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
    answers: Array<{ question_id: string; selected_answer: string; confidence?: number }>;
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
      quiz_answers: Array<{
        question_id: string;
        selected_answer: string;
        confidence?: number;
      }>;
    }
  ) => (await apiClient.post(`/lessons/${dayNumber}/complete`, payload)).data,

  markLevel1ReadingComplete: async (dayNumber: number) =>
    (await apiClient.post(`/lessons/${dayNumber}/reading-complete`, {})).data,

  saveLevel1TypingResult: async (
    dayNumber: number,
    payload: {
      wpm: number;
      accuracy: number;
      total_mistakes: number;
      time_spent_seconds: number;
      characters_typed: number;
      mistakes_detail: Array<{ position: number; expected: string; typed: string }>;
    }
  ) =>
    (await apiClient.post<TypingResult>(`/lessons/${dayNumber}/typing-results`, payload)).data,

  completeLevel1Conversation: async (
    dayNumber: number,
    payload: { lines_practiced: number; role_play_completed: boolean }
  ) =>
    (await apiClient.post(`/lessons/${dayNumber}/conversation-complete`, payload)).data,

  saveLevel1Reflection: async (dayNumber: number, answers: Record<string, string>) =>
    (await apiClient.put<LessonReflection>(`/lessons/${dayNumber}/reflection`, { answers })).data,

  uploadHandwrittenNote: async (dayNumber: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return (
      await apiClient.post<HandwrittenNote>(`/lessons/${dayNumber}/notes`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    ).data;
  },

  replaceHandwrittenNote: async (dayNumber: number, noteId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return (
      await apiClient.put<HandwrittenNote>(`/lessons/${dayNumber}/notes/${noteId}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    ).data;
  },

  deleteHandwrittenNote: async (dayNumber: number, noteId: string) =>
    (await apiClient.delete<{ message: string }>(`/lessons/${dayNumber}/notes/${noteId}`)).data,

  fetchPrivateMediaUrl: async (relativeApiPath: string): Promise<string> => {
    const stripped = relativeApiPath.replace(/^\/api\/v1/, '');
    const res = await apiClient.get(stripped, { responseType: 'blob' });
    return URL.createObjectURL(res.data as Blob);
  },

  getTranslationQuiz: async (day?: number) =>
    (
      await apiClient.get<TranslationQuizQuestion[]>('/lessons/translation-practice/quiz', {
        params: day ? { day } : undefined,
      })
    ).data,

  submitTranslationQuiz: async (payload: {
    day_number: number;
    answers: Array<{ question_id: string; selected_tamil: string; confidence?: number }>;
  }) =>
    (await apiClient.post<TranslationPracticeResult>('/lessons/translation-practice/submit', payload))
      .data,

  listVocabulary: async (params?: { difficulty?: string; search?: string }) =>
    (await apiClient.get<VocabularyItem[]>('/courses/vocabulary', { params })).data,

  getDailyWords: async (day?: number) =>
    (
      await apiClient.get<DailyWordsResponse>('/vocabulary/daily', {
        params: day ? { day } : undefined,
      })
    ).data,

  reviewVocabulary: async (
    vocabularyId: string,
    payload: {
      mastery_status?: 'learning' | 'practiced' | 'mastered';
      is_weak_point?: boolean;
      weak_note?: string;
      spoken_practiced?: boolean;
      listened_practiced?: boolean;
    }
  ) => (await apiClient.post<VocabularyItem>(`/vocabulary/${vocabularyId}/review`, payload)).data,

  getMyDictionary: async (params?: {
    weak_only?: boolean;
    favourite_only?: boolean;
    sort?: 'recent' | 'alphabetical';
    search?: string;
  }) => (await apiClient.get<MyDictionaryResponse>('/vocabulary/my-dictionary', { params })).data,

  addMyDictionaryWord: async (payload: {
    word: string;
    phonetic?: string;
    part_of_speech?: string;
    meaning_english?: string;
    meaning_tamil?: string;
    example_sentence?: string;
    example_tamil?: string;
    personal_note?: string;
    is_favourite?: boolean;
    is_weak_point?: boolean;
  }) => (await apiClient.post<UserDictionaryWord>('/vocabulary/my-dictionary', payload)).data,

  updateMyDictionaryWord: async (
    wordId: string,
    payload: {
      word?: string;
      meaning_english?: string;
      meaning_tamil?: string;
      example_sentence?: string;
      example_tamil?: string;
      personal_note?: string;
      is_favourite?: boolean;
      is_weak_point?: boolean;
      mastery_status?: 'learning' | 'practiced' | 'mastered';
      practiced_now?: boolean;
    }
  ) =>
    (await apiClient.patch<UserDictionaryWord>(`/vocabulary/my-dictionary/${wordId}`, payload))
      .data,

  deleteMyDictionaryWord: async (wordId: string) =>
    (await apiClient.delete(`/vocabulary/my-dictionary/${wordId}`)).data,

  synthesizeTamilSpeech: async (
    text: string,
    speed: 'slow' | 'normal' | 'fast' = 'normal'
  ): Promise<Blob> => {
    const res = await apiClient.post(
      '/vocabulary/tts/tamil',
      { text, speed },
      { responseType: 'blob' }
    );
    return res.data as Blob;
  },

  synthesizeSpeech: async (
    text: string,
    language: 'en' | 'ta',
    speed: 'slow' | 'normal' | 'fast' = 'normal'
  ): Promise<Blob> => {
    const res = await apiClient.post(
      '/vocabulary/tts/speech',
      { text, language, speed },
      { responseType: 'blob' }
    );
    return res.data as Blob;
  },

  listReadAloudSentences: async (week?: number) =>
    (
      await apiClient.get<ReadAloudOverview>('/read-aloud/sentences', {
        params: week ? { week } : undefined,
      })
    ).data,

  practiceReadAloudSentence: async (sentenceNumber: number, formData: FormData) =>
    (
      await apiClient.post<ReadAloudSentence>(
        `/read-aloud/sentences/${sentenceNumber}/practice`,
        formData
      )
    ).data,

  getWeeklyTests: async (week: number) =>
    (await apiClient.get<WeeklyTestOverview>('/read-aloud/weekly-tests', { params: { week } })).data,

  uploadWeeklyTestClip: async (weekNumber: number, formData: FormData) =>
    (
      await apiClient.post<WeeklyTestClipMeta>(
        `/read-aloud/weekly-tests/${weekNumber}/upload-clip`,
        formData
      )
    ).data,

  submitWeeklyTest: async (
    weekNumber: number,
    payload: {
      session_id?: string;
      sentence_numbers: number[];
      clips: WeeklyTestClipMeta[];
      quiz_answers: Array<{ question_id: string; selected_tamil: string; confidence?: number }>;
      student_notes?: string;
    }
  ) =>
    (await apiClient.post<ProctorWeeklyTest>(`/read-aloud/weekly-tests/${weekNumber}/submit`, payload))
      .data,

  listSpeakingRecordings: async () =>
    (await apiClient.get<SpeakingRecording[]>('/speaking/recordings')).data,

  uploadSpeakingRecording: async (formData: FormData) =>
    (await apiClient.post<SpeakingRecording>('/speaking/recordings', formData)).data,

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
      answers: Array<{ question_index: number; selected_answer: string; confidence?: number }>;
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
    self_notes?: string;
  }) => (await apiClient.post<WritingSubmission>('/writing/submissions', payload)).data,

  deleteWritingSubmission: async (submissionId: string) =>
    (await apiClient.delete(`/writing/submissions/${submissionId}`)).data,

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
  updateAdminUserRole: async (userId: string, role: 'learner' | 'proctor' | 'admin') =>
    (await apiClient.patch(`/admin/users/${userId}/role`, { role })).data,
  getAdminReports: async () => (await apiClient.get('/admin/reports')).data,
  updateAdminReport: async (reportId: string, status: string) =>
    (await apiClient.patch(`/admin/reports/${reportId}`, { status })).data,

  getProctorTests: async (params?: { status?: string; week?: number }) =>
    (await apiClient.get<ProctorWeeklyTest[]>('/proctor/tests', { params })).data,
  gradeProctorTest: async (
    testId: string,
    payload: {
      status: 'passed' | 'needs_retry';
      clarity_score: number;
      fluency_score: number;
      overall_score: number;
      proctor_remarks: string;
    }
  ) => (await apiClient.patch<ProctorWeeklyTest>(`/proctor/tests/${testId}/grade`, payload)).data,
  getProctorSessions: async () =>
    (await apiClient.get<ProctorWeeklySession[]>('/proctor/sessions')).data,
  createProctorSession: async (payload: {
    week_number: number;
    title: string;
    proctor_name?: string;
    scheduled_at: string;
    meeting_info?: string;
    notes?: string;
  }) => (await apiClient.post<ProctorWeeklySession>('/proctor/sessions', payload)).data,
  getProctorStudents: async () =>
    (await apiClient.get<ProctorStudentProgress[]>('/proctor/students')).data,
};
