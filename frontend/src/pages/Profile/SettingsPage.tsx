import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Languages, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Button, Card, PageHeader } from '../../components/ui';

export const SettingsPage: React.FC = () => {
  const { auth, refreshAuth, signOut } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [explanationLang, setExplanationLang] = useState<'english' | 'tamil'>(
    auth?.profile.preferred_explanation_language || 'english'
  );
  const [ttsSpeed, setTtsSpeed] = useState<'slow' | 'normal' | 'fast'>(
    auth?.preferences.tts_speed || 'normal'
  );
  const [recordingConsent, setRecordingConsent] = useState(
    Boolean(auth?.preferences.recording_consent_given)
  );
  const [roomInvites, setRoomInvites] = useState(
    Boolean(auth?.preferences.allow_human_room_invites)
  );
  const [profileVisible, setProfileVisible] = useState(
    Boolean(auth?.preferences.privacy_profile_visible)
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all([
        speakflowApi.updateProfile({ preferred_explanation_language: explanationLang }),
        speakflowApi.updatePreferences({
          tts_speed: ttsSpeed,
          recording_consent_given: recordingConsent,
          allow_human_room_invites: roomInvites,
          privacy_profile_visible: profileVisible,
        }),
      ]);
      await refreshAuth();
      pushToast('Settings saved!', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAllRecordings = async () => {
    if (!window.confirm('Delete all your saved voice recordings from Speaking Lab?')) return;
    try {
      const list = await speakflowApi.listSpeakingRecordings();
      await Promise.all(list.map((r) => speakflowApi.deleteSpeakingRecording(r.id)));
      pushToast('All stored voice recordings deleted.', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleDeleteAccount = async () => {
    const confirmText = window.prompt(
      'Type DELETE to permanently remove your SpeakFlow account and all recordings:'
    );
    if (confirmText !== 'DELETE') return;
    setDeleting(true);
    try {
      await speakflowApi.deleteAccount();
      await signOut();
      navigate('/');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Settings & Privacy"
        subtitle="Control your explanation language, audio speed, and data privacy."
      />

      <Card tone="ivory" className="space-y-5 border-soft-mauve">
        <div className="flex items-center gap-2">
          <Languages className="h-5 w-5 text-royal-plum" />
          <h2 className="text-lg font-bold text-royal-plum">Language & Audio Preferences</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-royal-plum">
              Explanation Language
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setExplanationLang('english')}
                className={`rounded-xl border py-2.5 text-sm font-bold cursor-pointer ${
                  explanationLang === 'english'
                    ? 'bg-blush-pink text-deep-night border-blush-pink'
                    : 'bg-ivory text-deep-night border-soft-mauve hover:border-royal-plum'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setExplanationLang('tamil')}
                className={`rounded-xl border py-2.5 text-sm font-bold cursor-pointer ${
                  explanationLang === 'tamil'
                    ? 'bg-blush-pink text-deep-night border-blush-pink'
                    : 'bg-ivory text-deep-night border-soft-mauve hover:border-royal-plum'
                }`}
              >
                English + Tamil Meanings
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-royal-plum">
              Default Audio Speed
            </label>
            <select
              value={ttsSpeed}
              onChange={(e) => setTtsSpeed(e.target.value as typeof ttsSpeed)}
              className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
            >
              <option value="slow">Slow (0.85x)</option>
              <option value="normal">Normal (1.0x)</option>
              <option value="fast">Fast (1.15x)</option>
            </select>
          </div>
        </div>
      </Card>

      <Card tone="ivory" className="space-y-4 border-soft-mauve">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-royal-plum" />
          <h2 className="text-lg font-bold text-royal-plum">Privacy & Consent</h2>
        </div>

        <label className="flex items-center justify-between rounded-xl border border-soft-mauve bg-ivory p-4 text-sm font-semibold text-deep-night cursor-pointer">
          <span>Microphone & private voice recording consent</span>
          <input
            type="checkbox"
            checked={recordingConsent}
            onChange={(e) => setRecordingConsent(e.target.checked)}
            className="h-4 w-4 accent-blush-pink"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-soft-mauve bg-ivory p-4 text-sm font-semibold text-deep-night cursor-pointer">
          <span>Allow Conversation Room invitations</span>
          <input
            type="checkbox"
            checked={roomInvites}
            onChange={(e) => setRoomInvites(e.target.checked)}
            className="h-4 w-4 accent-blush-pink"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-soft-mauve bg-ivory p-4 text-sm font-semibold text-deep-night cursor-pointer">
          <span>Show my display name in rooms</span>
          <input
            type="checkbox"
            checked={profileVisible}
            onChange={(e) => setProfileVisible(e.target.checked)}
            className="h-4 w-4 accent-blush-pink"
          />
        </label>

        <Button variant="primary" onClick={() => void handleSave()} loading={saving}>
          Save Settings
        </Button>
      </Card>

      <Card tone="midnight" className="space-y-4 border-soft-mauve">
        <h2 className="text-lg font-bold text-ivory">Data & Account Removal</h2>
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outlineDark"
            onClick={() => void handleDeleteAllRecordings()}
          >
            <Trash2 className="h-4 w-4 text-blush-pink" />
            Delete All Stored Voice Recordings
          </Button>
          <Button
            type="button"
            variant="secondary"
            loading={deleting}
            onClick={() => void handleDeleteAccount()}
          >
            <Trash2 className="h-4 w-4 text-blush-pink" />
            Delete SpeakFlow Account
          </Button>
        </div>
      </Card>
    </div>
  );
};
