import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  Mic,
  RefreshCw,
  Save,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import type {
  HandwrittenNote,
  LessonReflection,
  SpeakingRecording,
} from '../../types/api';
import { Badge, Button, Card } from '../ui';

const REFLECTION_QUESTIONS = [
  '1. What did I learn today?',
  '2. What new English words did I learn?',
  "3. What did I understand from today's reading?",
  '4. What conversation did I practise?',
  '5. What was difficult for me today?',
  '6. What did I complete successfully?',
  '7. What do I want to improve tomorrow?',
];

const PrivateAudioClip: React.FC<{
  audioUrl: string;
}> = ({ audioUrl }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    void speakflowApi
      .fetchPrivateMediaUrl(audioUrl)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [audioUrl]);

  if (failed) {
    return (
      <span className="text-xs font-semibold text-steel-blue">
        Audio preview unavailable.
      </span>
    );
  }
  if (!blobUrl) {
    return <span className="text-xs font-semibold text-steel-blue">Loading audio...</span>;
  }
  return <audio controls src={blobUrl} className="w-full h-9" />;
};

const PrivateNoteThumbnail: React.FC<{
  note: HandwrittenNote;
  onReplace: (noteId: string, file: File) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
}> = ({ note, onReplace, onDelete }) => {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    void speakflowApi
      .fetchPrivateMediaUrl(note.image_url)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setImgUrl(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [note.image_url]);

  return (
    <div className="rounded-xl border border-mocha/55 bg-ice-white p-3 space-y-2.5 flex flex-col justify-between">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Badge tone="sky">Page {note.page_number}</Badge>
          <span className="text-[11px] font-semibold text-steel-blue truncate max-w-[9rem]">
            {note.file_name}
          </span>
        </div>

        <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-mocha/40 bg-sky-blue/15 flex items-center justify-center">
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={`Handwritten Day ${note.day_number} Page ${note.page_number}`}
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-xs font-semibold text-steel-blue">Loading preview...</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-1">
        <input
          ref={replaceInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            try {
              await onReplace(note.id, f);
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy}
          onClick={() => replaceInputRef.current?.click()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Replace Photo
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onDelete(note.id);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete Photo
        </Button>
      </div>
    </div>
  );
};

interface Part3SpeakingReflectionSectionProps {
  lessonId: string;
  dayNumber: number;
  dayTitle: string;
  speakingPrompt: string;
  reflectionQuestions: string[];
  recordings: SpeakingRecording[];
  savedReflection?: LessonReflection | null;
  handwrittenNotes: HandwrittenNote[];
  part3Completed: boolean;
  onRefreshLesson: () => Promise<void>;
}

export const Part3SpeakingReflectionSection: React.FC<Part3SpeakingReflectionSectionProps> = ({
  lessonId,
  dayNumber,
  dayTitle,
  speakingPrompt,
  reflectionQuestions,
  recordings,
  savedReflection,
  handwrittenNotes,
  part3Completed,
  onRefreshLesson,
}) => {
  const { auth } = useAuth();
  const { pushToast } = useToast();

  // A. Voice Recording State
  const [consentChecked, setConsentChecked] = useState(
    Boolean(auth?.preferences.recording_consent_given)
  );
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const [savingAudio, setSavingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // B. Written Reflection State
  const questionsList =
    reflectionQuestions.length === 7 ? reflectionQuestions : REFLECTION_QUESTIONS;
  const [answers, setAnswers] = useState<Record<string, string>>(
    () => savedReflection?.answers ?? {}
  );
  const [dirtyReflection, setDirtyReflection] = useState(false);
  const [savingReflection, setSavingReflection] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    savedReflection?.updated_at ?? null
  );

  useEffect(() => {
    if (savedReflection && !dirtyReflection) {
      setAnswers(savedReflection.answers || {});
      setLastSavedAt(savedReflection.updated_at);
    }
  }, [savedReflection, dirtyReflection]);

  // Auto-save written reflection cleanly when idle for 1.5s
  useEffect(() => {
    if (!dirtyReflection) return;
    const handle = window.setTimeout(() => {
      void persistReflection(true);
    }, 1500);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, dirtyReflection]);

  // C. Handwritten Note Photo Staged Preview State
  const [stagedPhoto, setStagedPhoto] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const uploadFileRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    };
  }, [recordedPreviewUrl, stagedPreviewUrl]);

  const formatTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const handleStartRecording = async () => {
    if (!consentChecked) {
      pushToast('Please confirm microphone recording consent first.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      pushToast('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
        setRecordedBlob(blob);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecordedBlob(null);
      setElapsedSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((sec) => sec + 1);
      }, 1000);
    } catch {
      pushToast('Unable to access your microphone. Please check browser permissions.');
    }
  };

  const handleStopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleClearDraftRecording = () => {
    if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
    setRecordedBlob(null);
    setRecordedPreviewUrl(null);
    setElapsedSeconds(0);
  };

  const handleSaveRecording = async () => {
    if (!recordedBlob) return;
    setSavingAudio(true);
    try {
      const ext = recordedBlob.type.includes('mp4')
        ? 'm4a'
        : recordedBlob.type.includes('ogg')
          ? 'ogg'
          : 'webm';
      const fd = new FormData();
      fd.append('audio', recordedBlob, `day-${dayNumber}-reflection.${ext}`);
      fd.append('topic', `Day ${dayNumber}: What Did You Learn Today?`);
      fd.append('prompt', speakingPrompt);
      fd.append('duration_seconds', String(Math.max(1, elapsedSeconds)));
      fd.append('consent_confirmed', String(consentChecked));
      fd.append('lesson_id', lessonId);
      await speakflowApi.uploadSpeakingRecording(fd);
      handleClearDraftRecording();
      pushToast('Voice recording saved to your Day reflection!', 'success');
      await onRefreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSavingAudio(false);
    }
  };

  const handleDeleteSavedRecording = async (recId: string) => {
    try {
      await speakflowApi.deleteSpeakingRecording(recId);
      pushToast('Recording deleted.', 'success');
      await onRefreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const totalWordCount = useMemo(
    () =>
      Object.values(answers).reduce(
        (sum, val) => sum + (val || '').trim().split(/\s+/).filter(Boolean).length,
        0
      ),
    [answers]
  );

  const persistReflection = async (silent = false) => {
    setSavingReflection(true);
    try {
      const saved = await speakflowApi.saveLevel1Reflection(dayNumber, answers);
      setDirtyReflection(false);
      setLastSavedAt(saved.updated_at);
      if (!silent) {
        pushToast('Written reflection saved!', 'success');
      }
      await onRefreshLesson();
    } catch (err) {
      if (!silent) pushToast(extractErrorMessage(err));
    } finally {
      setSavingReflection(false);
    }
  };

  const handleSelectPhoto = (file?: File | null) => {
    if (!file) return;
    const validMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
      file.type.toLowerCase()
    );
    const validExt = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validMime && !validExt) {
      pushToast('Please choose a JPG, JPEG, PNG, or WEBP photo.');
      return;
    }
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedPhoto(file);
    setStagedPreviewUrl(URL.createObjectURL(file));
  };

  const handleSavePhoto = async () => {
    if (!stagedPhoto) return;
    setUploadingPhoto(true);
    try {
      await speakflowApi.uploadHandwrittenNote(dayNumber, stagedPhoto);
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
      setStagedPhoto(null);
      setStagedPreviewUrl(null);
      pushToast('Handwritten notes photo uploaded!', 'success');
      await onRefreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleReplacePhoto = async (noteId: string, file: File) => {
    try {
      await speakflowApi.replaceHandwrittenNote(dayNumber, noteId, file);
      pushToast('Handwritten note photo replaced!', 'success');
      await onRefreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleDeletePhoto = async (noteId: string) => {
    try {
      await speakflowApi.deleteHandwrittenNote(dayNumber, noteId);
      pushToast('Handwritten note photo removed.', 'success');
      await onRefreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const hasRecordingDone = recordings.length > 0;
  const hasReflectionDone = Boolean(savedReflection && savedReflection.word_count > 0);
  const hasNotesDone = handwrittenNotes.length > 0;

  return (
    <div className="space-y-6">
      <Card tone="espresso" className="space-y-2 border-mocha/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="sky">PART 3 – SPEAKING &amp; REFLECTION</Badge>
            {part3Completed && (
              <Badge tone="steel">
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-blue" /> Completed
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ice-white">
            <span>A. Voice: {hasRecordingDone ? 'Done' : 'Pending'}</span>
            <span>• B. Reflection: {hasReflectionDone ? 'Done' : 'Pending'}</span>
            <span>• C. Handwritten Notes: {hasNotesDone ? 'Done' : 'Pending'}</span>
          </div>
        </div>
        <h2 className="text-xl font-extrabold text-ice-white">
          Speaking, Notebook Reflection &amp; Handwritten Notes
        </h2>
        <p className="text-xs font-medium text-ice-white/85">
          Complete all three activities below so today’s spoken summary, written answers, and
          handwritten notebook pages are stored in your Day {dayNumber} portfolio.
        </p>
      </Card>

      {/* Activity A: Record Your Voice */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-steel-blue" />
            <h3 className="text-lg font-extrabold text-espresso">
              A. What Did You Learn Today?
            </h3>
          </div>
          {hasRecordingDone && <Badge tone="sky">Saved ({recordings.length})</Badge>}
        </div>

        <p className="text-sm font-semibold text-steel-blue">
          Speak about what you learned today. Explain the new words, reading passage, conversation,
          and anything you found interesting.
        </p>

        <div className="rounded-xl border border-sky-blue bg-sky-blue/20 p-3.5 text-xs font-semibold text-espresso">
          <strong>Day {dayNumber} Speaking Guide:</strong> {speakingPrompt}
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-mocha/45 bg-ice-white p-3 text-xs font-semibold text-espresso cursor-pointer">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-steel-blue"
          />
          <span>
            I consent to SpeakFlow recording and securely saving my Day {dayNumber} voice summary so
            I can replay it anytime.
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2.5">
          {!recording ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => void handleStartRecording()}
            >
              <Mic className="h-4 w-4" />
              Start Recording
            </Button>
          ) : (
            <Button type="button" variant="highlight" onClick={handleStopRecording}>
              <Square className="h-4 w-4" />
              Stop Recording ({formatTimer(elapsedSeconds)})
            </Button>
          )}

          {recording && (
            <Badge tone="espresso" className="animate-pulse">
              Recording • {formatTimer(elapsedSeconds)}
            </Badge>
          )}
        </div>

        {recordedPreviewUrl && (
          <div className="rounded-xl border border-steel-blue bg-sky-blue/25 p-4 space-y-3">
            <p className="text-xs font-bold text-espresso">
              Preview Your Recording ({formatTimer(elapsedSeconds)})
            </p>
            <audio controls src={recordedPreviewUrl} className="w-full h-10" />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={savingAudio}
                onClick={() => void handleSaveRecording()}
              >
                <Save className="h-3.5 w-3.5" />
                Save Recording
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleClearDraftRecording}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete &amp; Re-record
              </Button>
            </div>
          </div>
        )}

        {recordings.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-steel-blue">
              Saved Recordings for Day {dayNumber}
            </h4>
            {recordings.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-mocha/45 bg-ice-white p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-espresso">
                    {rec.topic} • {Math.round(rec.duration_seconds)}s
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-steel-blue font-semibold">
                      {new Date(rec.created_at).toLocaleDateString()}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleDeleteSavedRecording(rec.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                </div>
                <PrivateAudioClip audioUrl={rec.audio_url} />
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Activity B: Written Daily Reflection */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-steel-blue" />
            <div>
              <h3 className="text-lg font-extrabold text-espresso">
                B. Write What You Learned Today
              </h3>
              <p className="text-xs font-semibold text-steel-blue">
                Day {dayNumber}: {dayTitle} • Date:{' '}
                {savedReflection?.reflection_date || new Date().toISOString().slice(0, 10)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="sky">{totalWordCount} words</Badge>
            <Badge tone="steel">
              {savingReflection
                ? 'Saving...'
                : dirtyReflection
                  ? 'Unsaved edits'
                  : lastSavedAt
                    ? 'Auto-saved'
                    : 'Not saved yet'}
            </Badge>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-mocha/50 bg-sky-blue/10 p-4">
          {questionsList.map((qLabel, idx) => {
            const key = `q${idx + 1}`;
            return (
              <div key={key} className="space-y-1">
                <label
                  htmlFor={`reflection-${dayNumber}-${key}`}
                  className="block text-xs font-bold text-espresso"
                >
                  {qLabel}
                </label>
                <textarea
                  id={`reflection-${dayNumber}-${key}`}
                  rows={2}
                  value={answers[key] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAnswers((prev) => ({ ...prev, [key]: val }));
                    setDirtyReflection(true);
                  }}
                  placeholder="Write clearly in your own English words..."
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs sm:text-sm font-medium text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-steel-blue">
            Your notebook entries auto-save as you pause typing and remain editable anytime.
          </p>
          <Button
            type="button"
            variant="primary"
            loading={savingReflection}
            onClick={() => void persistReflection(false)}
          >
            <Save className="h-4 w-4" />
            Save Reflection
          </Button>
        </div>
      </Card>

      {/* Activity C: Upload Handwritten Daily Notes */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImagePlus className="h-5 w-5 text-steel-blue" />
            <h3 className="text-lg font-extrabold text-espresso">
              C. Upload Your Handwritten Daily Notes
            </h3>
          </div>
          {hasNotesDone && <Badge tone="sky">{handwrittenNotes.length} page(s) saved</Badge>}
        </div>

        <p className="text-sm font-semibold text-steel-blue">
          Write down what you learned today in a physical notebook or on paper. Take a photo of
          your handwritten notes and upload it here.
        </p>

        <div className="flex flex-wrap gap-2">
          <input
            ref={uploadFileRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              handleSelectPhoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleSelectPhoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            type="button"
            variant="primary"
            onClick={() => uploadFileRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Upload Photo (JPG / PNG / WEBP)
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => cameraInputRef.current?.click()}
          >
            <Camera className="h-4 w-4" />
            Take Photo with Camera
          </Button>
        </div>

        {stagedPhoto && stagedPreviewUrl && (
          <div className="rounded-xl border-2 border-steel-blue bg-sky-blue/20 p-4 space-y-3">
            <p className="text-xs font-bold text-espresso">
              Selected Photo Preview: {stagedPhoto.name}
            </p>
            <img
              src={stagedPreviewUrl}
              alt="Staged handwritten daily notes"
              className="max-h-72 rounded-xl border border-mocha/40 object-contain"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={uploadingPhoto}
                onClick={() => void handleSavePhoto()}
              >
                <Save className="h-3.5 w-3.5" />
                Save Photo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
                  setStagedPhoto(null);
                  setStagedPreviewUrl(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {handwrittenNotes.length > 0 && (
          <div className="space-y-2 pt-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-steel-blue">
              Uploaded Handwritten Pages for Day {dayNumber}
            </h4>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {handwrittenNotes.map((note) => (
                <PrivateNoteThumbnail
                  key={note.id}
                  note={note}
                  onReplace={handleReplacePhoto}
                  onDelete={handleDeletePhoto}
                />
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
