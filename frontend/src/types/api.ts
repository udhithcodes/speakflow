export type EnglishLevel = 'beginner' | 'elementary' | 'intermediate' | 'upper_intermediate';
export type ExplanationLanguage = 'english' | 'tamil';
export type FocusSkill = 'speaking' | 'listening' | 'grammar' | 'vocabulary' | 'writing' | 'all';

export interface User {
  id: string;
  email: string;
  email_verified: boolean;
  full_name: string;
  first_name?: string | null;
  last_name?: string | null;
  avatar_url?: string | null;
  role: 'learner' | 'admin' | string;
  onboarding_completed: boolean;
  created_at: string;
}

export interface UserProfile {
  display_name: string;
  age_range?: string | null;
  country?: string | null;
  city?: string | null;
  current_level: EnglishLevel;
  learning_goal: string;
  preferred_explanation_language: ExplanationLanguage;
  daily_study_minutes: 15 | 30 | 45 | 60;
  focus_skill: FocusSkill;
  initial_confidence_score?: number | null;
  bio?: string | null;
}

export interface UserPreference {
  recording_consent_given: boolean;
  recording_consent_at?: string | null;
  allow_human_room_invites: boolean;
  email_reminders: boolean;
  tts_speed: 'slow' | 'normal' | 'fast';
  privacy_profile_visible: boolean;
}

export interface AuthMeResponse {
  user: User;
  profile: UserProfile;
  preferences: UserPreference;
  csrf_token?: string | null;
}

export interface IntegrationStatus {
  database_configured: boolean;
  google_oauth_configured: boolean;
  ai_configured: boolean;
  ai_provider?: string | null;
  stt_configured: boolean;
  tts_configured: boolean;
  acoustic_pronunciation_configured: boolean;
}

export interface LessonSummary {
  id: string;
  day_number: number;
  level_number: number;
  title: string;
  objective: string;
  estimated_minutes: number;
  is_assessment_day: boolean;
  status: 'not_started' | 'in_progress' | 'completed';
  score?: number | null;
  xp_earned: number;
}

export interface CourseLevel {
  id: string;
  level_number: number;
  title: string;
  description: string;
  day_start: number;
  day_end: number;
  lessons: LessonSummary[];
}

export interface CourseRoadmap {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  total_days: number;
  current_day: number;
  completed_days: number;
  levels: CourseLevel[];
}

export interface VocabularyItem {
  id: string;
  lesson_id?: string | null;
  word: string;
  phonetic?: string | null;
  part_of_speech: string;
  meaning_english: string;
  meaning_tamil: string;
  example_sentence: string;
  example_tamil?: string | null;
  difficulty_level: string;
  mastery_status: 'learning' | 'practiced' | 'mastered';
}

export interface AssessmentQuestion {
  id: string;
  assessment_type: string;
  skill_category: string;
  prompt: string;
  prompt_tamil?: string | null;
  options: string[];
  order_index: number;
}

export interface LessonDetail {
  id: string;
  day_number: number;
  level_number: number;
  level_title: string;
  title: string;
  objective: string;
  concept_explanation: string;
  grammar_tip: string;
  grammar_examples: Array<{ pattern: string; example: string; avoid: string; why: string }>;
  useful_sentences: Array<{ en: string; ta: string; context: string }>;
  speaking_prompt: string;
  daily_challenge_prompt: string;
  listening_script: {
    title: string;
    situation: string;
    lines: Array<{ speaker: string; text: string }>;
    question: string;
    options: string[];
    answer: string;
  };
  writing_prompt: string;
  estimated_minutes: number;
  is_assessment_day: boolean;
  translation_tamil?: {
    language_code: string;
    objective: string;
    concept_explanation: string;
    grammar_tip: string;
    useful_sentences_notes: Array<{ en: string; ta: string }>;
    speaking_prompt_note: string;
    daily_challenge_note: string;
  } | null;
  activities: Array<{
    id: string;
    activity_type: string;
    order_index: number;
    title: string;
    instructions: string;
    instructions_tamil?: string | null;
    payload: Record<string, unknown>;
  }>;
  vocabulary_items: VocabularyItem[];
  assessment_questions: AssessmentQuestion[];
  progress_status: 'not_started' | 'in_progress' | 'completed';
  completed_sections: string[];
  score?: number | null;
  xp_earned: number;
}

export interface DashboardData {
  user_display_name: string;
  preferred_explanation_language: ExplanationLanguage;
  current_level: EnglishLevel;
  learning_goal: string;
  daily_study_minutes: number;
  current_day: number;
  current_level_number: number;
  current_level_title: string;
  today_lesson_id?: string | null;
  today_topic: string;
  today_lesson_status: 'not_started' | 'in_progress' | 'completed';
  completed_days: number;
  total_days: number;
  current_streak: number;
  longest_streak: number;
  total_xp: number;
  total_study_minutes: number;
  progress: {
    speaking: number;
    listening: number;
    writing: number;
    vocabulary: number;
    overall_course: number;
  };
  weekly_activity: Array<{
    date: string;
    day_label: string;
    minutes_spent: number;
    xp_earned: number;
    activities_completed: number;
  }>;
}

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string;
  description_tamil?: string | null;
  category: string;
  xp_reward: number;
  icon_name: string;
  unlocked: boolean;
  unlocked_at?: string | null;
}

export interface ProgressReport {
  completed_days: number;
  total_days: number;
  current_streak: number;
  longest_streak: number;
  total_xp: number;
  total_study_minutes: number;
  skill_progress: DashboardData['progress'];
  weekly_activity: DashboardData['weekly_activity'];
  assessment_history: Array<{
    id: string;
    assessment_type: string;
    overall_score: number;
    recommended_level: string;
    skill_breakdown: Record<string, number>;
    self_reported_confidence?: number | null;
    created_at: string;
  }>;
  recent_speaking_count: number;
  recent_listening_count: number;
  recent_writing_count: number;
  mastered_vocabulary_count: number;
}

export interface SpeakingRecording {
  id: string;
  lesson_id?: string | null;
  topic: string;
  prompt: string;
  mime_type: string;
  file_size_bytes: number;
  duration_seconds: number;
  transcript?: string | null;
  consent_confirmed: boolean;
  audio_url: string;
  created_at: string;
  assessment?: {
    id: string;
    evaluation_mode: 'transcription_based' | 'acoustic_pronunciation';
    acoustic_provider_available: boolean;
    fluency_score?: number | null;
    grammar_score?: number | null;
    vocabulary_score?: number | null;
    relevance_score?: number | null;
    pronunciation_score?: number | null;
    wpm?: number | null;
    corrected_sentence?: string | null;
    feedback_summary: string;
    feedback_tamil?: string | null;
    suggestions: Array<{ focus: string; tip: string }>;
    created_at: string;
  } | null;
}

export interface ListeningExercise {
  id: string;
  lesson_id?: string | null;
  title: string;
  situation: string;
  difficulty_level: string;
  dialogue_lines: Array<{ speaker: string; text: string }>;
  transcript: string;
  vocabulary_notes: Array<{ word: string; en: string; ta: string }>;
  questions: Array<{ question: string; options: string[]; answer: string }>;
}

export interface WritingSubmission {
  id: string;
  lesson_id?: string | null;
  submission_type: string;
  prompt: string;
  original_text: string;
  corrected_text?: string | null;
  natural_rewrite?: string | null;
  grammar_feedback: Array<{ issue: string; correction: string; explanation: string }>;
  vocabulary_suggestions: Array<{ original: string; better: string; reason: string }>;
  explanation?: string | null;
  explanation_tamil?: string | null;
  score?: number | null;
  created_at: string;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  transcript?: string | null;
  corrections: Array<{ original: string; corrected: string; reason: string }>;
  explanation?: string | null;
  explanation_tamil?: string | null;
  created_at: string;
}

export interface AISession {
  id: string;
  lesson_id?: string | null;
  mode: 'tutor' | 'speaking_practice' | 'roleplay' | 'interview';
  topic: string;
  explanation_language: string;
  difficulty_level: string;
  status: string;
  created_at: string;
  messages: AIMessage[];
}

export interface ConversationRoom {
  id: string;
  title: string;
  topic: string;
  room_type: 'one_to_one' | 'group';
  difficulty_level: 'beginner' | 'intermediate' | 'advanced';
  max_participants: number;
  created_by: string;
  is_active: boolean;
  member_count: number;
  joined: boolean;
  created_at: string;
}

export interface RoomMessage {
  id: string;
  room_id: string;
  user_id: string;
  sender_name: string;
  sender_avatar?: string | null;
  content: string;
  is_flagged: boolean;
  created_at: string;
}

export interface VoiceMessage {
  id: string;
  room_id: string;
  user_id: string;
  sender_name: string;
  mime_type: string;
  duration_seconds: number;
  transcript?: string | null;
  audio_url: string;
  created_at: string;
}
