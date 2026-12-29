import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, ShieldCheck, Sparkles, Square, Trash2, Volume2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { BACKEND_ORIGIN, extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
  ServiceNotice,
} from '../../components/ui';

const SPEAKING_PROMPTS = [
  {
    topic: 'Self Introduction',
    prompt: 'Introduce yourself to a new teammate: your name, hometown, role, and one hobby.',
  },
  {
    topic: 'Daily Routine',
    prompt: 'Describe your morning routine and how you unwind after work or study.',
  },
  {
    topic: 'Overcoming a Challenge',
    prompt: 'Tell a short story about a challenge you faced recently and what you learned.',
  },
  {
    topic: 'Interview Pitch',
    prompt: 'Explain one project or achievement you are proud of using Problem -> Action -> Result.',
  },
];

export const SpeakingLabPage: React.FC = () => {
  const [params] = useSearchParams();
  const { auth, integrations, refreshAuth } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const initialTopic = params.get('topic') || SPEAKING_PROMPTS[0].topic;
  const lessonId = params.get('lessonId') || undefined;

  const [topic, setTopic] = useState(initialTopic);
  const [prompt, setPrompt] = useState(
    SPEAKING_PROMPTS.find((p) => p.topic === initialTopic)?.prompt ||
      `Speak aloud for 30-60 seconds about: ${initialTopic}`
  );
  const [consentChecked, setConsentChecked] = useState(
    Boolean(auth?.preferences.recording_consent_given)
  );
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [transcriptInput, setTranscriptInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const recordingsQuery = useQuery({
    queryKey: ['speaking-recordings'],
    queryFn: speakflowApi.listSpeakingRecordings,
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    if (!consentChecked) {
      pushToast('Please confirm microphone & private recording consent first.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      pushToast('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        setRecordedBlob(blob);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setElapsedSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);
    } catch {
      pushToast('Microphone access was denied. Allow mic permission in browser settings.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const handleSaveRecording = async () => {
    if (!recordedBlob) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('audio', recordedBlob, 'speakflow-recording.webm');
      formData.append('topic', topic);
      formData.append('prompt', prompt);
      formData.append('duration_seconds', String(Math.max(1, elapsedSeconds)));
      formData.append('consent_confirmed', String(consentChecked));
      if (lessonId) formData.append('lesson_id', lessonId);
      if (transcriptInput.trim()) formData.append('transcript', transcriptInput.trim());

      await speakflowApi.uploadSpeakingRecording(formData);
      pushToast('Recording saved securely! +20 XP', 'success');
      setRecordedBlob(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      setTranscriptInput('');
      setElapsedSeconds(0);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['speaking-recordings'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        refreshAuth(),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleEvaluate = async (recordingId: string, existingTranscript?: string | null) => {
    setEvaluatingId(recordingId);
    try {
      const text = existingTranscript || window.prompt('Confirm or type what you spoke for transcript-based analysis:');
      if (!text) {
        setEvaluatingId(null);
        return;
      }
      await speakflowApi.evaluateSpeakingRecording(recordingId, text);
      pushToast('AI speaking feedback generated!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['speaking-recordings'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleDelete = async (recordingId: string) => {
    try {
      await speakflowApi.deleteSpeakingRecording(recordingId);
      pushToast('Recording permanently deleted.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['speaking-recordings'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Speaking Lab"
        subtitle="Record real English answers, replay your voice, and review fluency & grammar feedback."
      />

      {integrations && !integrations.ai_configured && (
        <ServiceNotice
          title="AI Speaking Evaluation Not Configured"
          message="You can still record, play back, and delete your private audio recordings. To enable automated AI transcription & fluency scoring, configure AI settings on the backend."
          envHint="AI_PROVIDER, AI_API_KEY (and optional STT_PROVIDER)"
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recorder Studio */}
        <Card tone="warm" className="lg:col-span-7 space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-extrabold uppercase tracking-wide text-secondary">
              Choose a Speaking Prompt
            </label>
            <div className="flex flex-wrap gap-2">
              {SPEAKING_PROMPTS.map((item) => (
                <button
                  type="button"
                  key={item.topic}
                  onClick={() => {
                    setTopic(item.topic);
                    setPrompt(item.prompt);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    topic === item.topic
                      ? 'bg-primary text-cream border-primary'
                      : 'bg-cream text-primary border-muted-sage'
                  }`}
                >
                  {item.topic}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-muted-sage bg-cream p-4">
            <p className="text-xs font-bold text-secondary">Prompt</p>
            <p className="mt-1 text-base font-bold text-primary">{prompt}</p>
          </div>

          <label className="flex items-start gap-3 rounded-2xl border border-muted-sage bg-cream p-3.5 text-xs font-semibold text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span>
              I consent to SpeakFlow recording and privately storing my practice audio so I can
              replay and delete it anytime.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-4">
            {!isRecording ? (
              <Button type="button" size="lg" onClick={() => void startRecording()}>
                <Mic className="h-4 w-4" />
                Start Recording
              </Button>
            ) : (
              <Button type="button" size="lg" variant="secondary" onClick={stopRecording}>
                <Square className="h-4 w-4" />
                Stop ({elapsedSeconds}s)
              </Button>
            )}
            <Badge tone="soft">{isRecording ? `Recording: ${elapsedSeconds}s` : 'Ready'}</Badge>
          </div>

          {previewUrl && (
            <div className="space-y-4 rounded-2xl border border-muted-sage bg-cream p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-primary">
                <Volume2 className="h-4 w-4" />
                Preview Your Recording ({elapsedSeconds}s)
              </div>
              <audio controls src={previewUrl} className="w-full" />
              <div>
                <label className="mb-1 block text-xs font-bold text-secondary">
                  What you spoke (optional if STT is configured; helps instant evaluation)
                </label>
                <textarea
                  rows={2}
                  value={transcriptInput}
                  onChange={(e) => setTranscriptInput(e.target.value)}
                  placeholder="Type or paste what you said if backend speech-to-text is not configured..."
                  className="w-full rounded-xl border border-muted-sage bg-warm-neutral/40 p-3 text-sm font-medium text-primary focus:border-primary focus:outline-none"
                />
              </div>
              <Button type="button" loading={uploading} onClick={() => void handleSaveRecording()}>
                Save Recording Privately
              </Button>
            </div>
          )}
        </Card>

        {/* Pronunciation Transparency Card */}
        <Card tone="cream" className="lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-bold text-primary">How SpeakFlow Evaluates Speech</h2>
          </div>
          <p className="text-sm font-medium text-secondary leading-relaxed">
            SpeakFlow clearly separates <strong>transcription-based feedback</strong> (sentence
            structure, grammar, vocabulary, relevance, speaking rate) from{' '}
            <strong>acoustic pronunciation analysis</strong>.
          </p>
          <div className="rounded-2xl border border-muted-sage bg-warm-neutral/50 p-4 space-y-2 text-xs font-semibold text-primary">
            <p>
              • Transcription-Based Feedback:{' '}
              {integrations?.ai_configured ? 'Active' : 'Requires AI_API_KEY'}
            </p>
            <p>
              • Acoustic Pronunciation Analysis:{' '}
              {integrations?.acoustic_pronunciation_configured
                ? 'Active'
                : 'Not configured (no acoustic score is fabricated)'}
            </p>
          </div>
        </Card>
      </div>

      {/* Speaking History */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-primary">Your Speaking History</h2>
        {recordingsQuery.isLoading ? (
          <LoadingState label="Loading recordings..." />
        ) : (recordingsQuery.data || []).length === 0 ? (
          <Card tone="cream">
            <p className="text-sm font-semibold text-secondary">
              No recordings yet. Record your first speaking prompt above to start building confidence!
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {(recordingsQuery.data || []).map((rec) => (
              <Card key={rec.id} tone="cream" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone="soft">{rec.topic}</Badge>
                      <span className="text-xs font-semibold text-secondary">
                        {Math.round(rec.duration_seconds)}s •{' '}
                        {new Date(rec.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-primary">{rec.prompt}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={evaluatingId === rec.id}
                      onClick={() => void handleEvaluate(rec.id, rec.transcript)}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Analyze Fluency
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleDelete(rec.id)}
                      aria-label="Delete recording"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <audio controls src={`${BACKEND_ORIGIN}${rec.audio_url}`} className="w-full" />

                {rec.transcript && (
                  <p className="rounded-xl border border-muted-sage bg-warm-neutral/40 p-3 text-sm font-medium text-primary">
                    <span className="font-bold">Transcript:</span> {rec.transcript}
                  </p>
                )}

                {rec.assessment && (
                  <div className="rounded-2xl border border-muted-sage bg-soft-teal/25 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone="primary">
                        {rec.assessment.evaluation_mode === 'acoustic_pronunciation'
                          ? 'Acoustic + Transcription Evaluation'
                          : 'Transcription-Based Evaluation Only'}
                      </Badge>
                      {rec.assessment.wpm && (
                        <span className="text-xs font-bold text-primary">
                          Pace: {rec.assessment.wpm} WPM
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-bold">
                      <div className="rounded-xl bg-cream p-2.5 border border-muted-sage">
                        Fluency: {rec.assessment.fluency_score ?? '—'}%
                      </div>
                      <div className="rounded-xl bg-cream p-2.5 border border-muted-sage">
                        Grammar: {rec.assessment.grammar_score ?? '—'}%
                      </div>
                      <div className="rounded-xl bg-cream p-2.5 border border-muted-sage">
                        Vocabulary: {rec.assessment.vocabulary_score ?? '—'}%
                      </div>
                      <div className="rounded-xl bg-cream p-2.5 border border-muted-sage">
                        Relevance: {rec.assessment.relevance_score ?? '—'}%
                      </div>
                    </div>
                    {rec.assessment.corrected_sentence && (
                      <p className="text-sm font-bold text-primary">
                        More natural phrasing: “{rec.assessment.corrected_sentence}”
                      </p>
                    )}
                    <p className="text-sm font-medium text-primary">
                      {rec.assessment.feedback_summary}
                    </p>
                    {rec.assessment.feedback_tamil && (
                      <p className="text-xs font-medium text-secondary">
                        தமிழ்: {rec.assessment.feedback_tamil}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
