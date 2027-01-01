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
  role: 'learner' | 'proctor' | 'admin' | string;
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
  is_weak_point: boolean;
  weak_note?: string | null;
  spoken_count: number;
  spoken_today: boolean;
  listened_count?: number;
  listened_today?: boolean;
}

export interface DailyWordsResponse {
  day_number: number;
  lesson_title: string;
  total_words: number;
  spoken_today_count: number;
  listened_count?: number;
  completed_count?: number;
  weak_count?: number;
  words: VocabularyItem[];
}

export interface UserDictionaryWord {
  id: string;
  word: string;
  phonetic?: string | null;
  part_of_speech: string;
  meaning_english?: string | null;
  meaning_tamil?: string | null;
  example_sentence?: string | null;
  example_tamil?: string | null;
  personal_note?: string | null;
  is_favourite: boolean;
  is_weak_point: boolean;
  mastery_status: 'learning' | 'practiced' | 'mastered';
  practice_count: number;
  last_practiced_at?: string | null;
  created_at: string;
}

export interface MyDictionaryResponse {
  personal_words: UserDictionaryWord[];
  weak_curriculum_words: VocabularyItem[];
  total_personal: number;
  total_weak_points: number;
  total_favourites?: number;
}

export interface TranslationQuizQuestion {
  id: string;
  english_sentence: string;
  context?: string | null;
  options: string[];
}

export interface TranslationPracticeResult {
  day_number: number;
  score: number;
  correct_count: number;
  total_questions: number;
  average_confidence?: number | null;
  results: Array<{
    question_id: string;
    english_sentence: string;
    selected_tamil: string;
    correct_tamil: string;
    is_correct: boolean;
    confidence?: number | null;
  }>;
}

export interface ReadAloudSentence {
  id: string;
  sentence_number: number;
  week_number: number;
  lesson_day?: number | null;
  category: string;
  english_text: string;
  tamil_meaning: string;
  pronunciation_tip?: string | null;
  difficulty_level: string;
  is_completed: boolean;
  read_aloud_count: number;
  last_peak_volume?: number | null;
  has_audio: boolean;
  audio_url?: string | null;
  last_read_at?: string | null;
}

export interface ReadAloudOverview {
  total_sentences: number;
  completed_count: number;
  sentences: ReadAloudSentence[];
}

export interface ProctorWeeklySession {
  id: string;
  week_number: number;
  title: string;
  proctor_name: string;
  scheduled_at: string;
  meeting_info?: string | null;
  notes?: string | null;
  is_active: boolean;
}

export interface WeeklyTestClipMeta {
  sentence_number: number;
  english_text: string;
  storage_key: string;
  mime_type: string;
  duration_seconds: number;
  audio_url?: string | null;
}

export interface ProctorWeeklyTest {
  id: string;
  user_id: string;
  student_name?: string | null;
  student_email?: string | null;
  week_number: number;
  session_id?: string | null;
  status: 'submitted' | 'passed' | 'needs_retry' | string;
  sentence_numbers: number[];
  clips: WeeklyTestClipMeta[];
  quiz_answers: Array<{
    question_id: string;
    english_sentence: string;
    selected_tamil: string;
    correct_tamil: string;
    is_correct: boolean;
    confidence?: number | null;
  }>;
  student_notes?: string | null;
  clarity_score?: number | null;
  fluency_score?: number | null;
  overall_score?: number | null;
  proctor_remarks?: string | null;
  proctor_name?: string | null;
  submitted_at: string;
  reviewed_at?: string | null;
}

export interface WeeklyTestOverview {
  week_number: number;
  sentences: ReadAloudSentence[];
  translation_quiz: TranslationQuizQuestion[];
  sessions: ProctorWeeklySession[];
  my_tests: ProctorWeeklyTest[];
}

export interface ProctorStudentProgress {
  user_id: string;
  display_name: string;
  email: string;
  sentences_read_count: number;
  passed_weekly_tests: number;
  pending_weekly_tests: number;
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

export interface TypingResult {
  id: string;
  day_number: number;
  wpm: number;
  accuracy: number;
  total_mistakes: number;
  time_spent_seconds: number;
  characters_typed: number;
  mistakes_detail: Array<{ position: number; expected: string; typed: string }>;
  created_at: string;
}

export interface LessonReflection {
  id: string;
  day_number: number;
  answers: Record<string, string>;
  word_count: number;
  reflection_date: string;
  updated_at: string;
}

export interface HandwrittenNote {
  id: string;
  day_number: number;
  page_number: number;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  image_url: string;
  created_at: string;
}

export interface Level1Summary {
  days_completed: number;
  total_level1_days: number;
  average_wpm: number;
  best_wpm: number;
  average_accuracy: number;
  recordings_count: number;
  reflections_count: number;
  handwritten_pages_count: number;
  total_reflection_words: number;
}

export interface Level1ConversationLine {
  line_number: number;
  speaker: string;
  text: string;
}

export interface Level1HighlightWord {
  word: string;
  meaning: string;
  tamil: string;
}

export type ReadingDifficulty = 'easy' | 'medium' | 'hard';

export interface Level1ReadingPoint {
  point_number: number;
  english: string;
  tamil: string;
  tanglish: string;
}

export interface Level1DayState {
  reading_title: string;
  reading_passage: string;
  reading_word_count: number;
  reading_points?: Level1ReadingPoint[];
  reading_point_ratings?: Record<string, ReadingDifficulty>;
  highlights: Level1HighlightWord[];
  speakers: string[];
  conversation_lines: Level1ConversationLine[];
  speaking_prompt: string;
  reflection_questions: string[];
  reading_completed: boolean;
  typing_results: TypingResult[];
  part1_completed: boolean;
  conversation_completed: boolean;
  conversation_lines_practiced: number;
  part2_completed: boolean;
  recordings: SpeakingRecording[];
  reflection?: LessonReflection | null;
  handwritten_notes: HandwrittenNote[];
  part3_completed: boolean;
  day_completed: boolean;
  level1_summary?: Level1Summary | null;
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
  translation_quiz: TranslationQuizQuestion[];
  progress_status: 'not_started' | 'in_progress' | 'completed';
  completed_sections: string[];
  score?: number | null;
  xp_earned: number;
  level1_data?: Level1DayState | null;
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
  daily_words_spoken_count?: number;
  sentences_read_count?: number;
  weak_points_count?: number;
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
