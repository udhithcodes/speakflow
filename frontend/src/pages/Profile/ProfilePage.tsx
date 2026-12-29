import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, PageHeader } from '../../components/ui';

export const ProfilePage: React.FC = () => {
  const { auth, refreshAuth } = useAuth();
  const { pushToast } = useToast();

  const user = auth?.user;
  const profile = auth?.profile;

  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [country, setCountry] = useState(profile?.country || '');
  const [city, setCity] = useState(profile?.city || '');
  const [ageRange, setAgeRange] = useState(profile?.age_range || '');
  const [currentLevel, setCurrentLevel] = useState(profile?.current_level || 'beginner');
  const [learningGoal, setLearningGoal] = useState(profile?.learning_goal || '');
  const [dailyMinutes, setDailyMinutes] = useState<15 | 30 | 45 | 60>(
    profile?.daily_study_minutes || 30
  );
  const [bio, setBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await speakflowApi.updateProfile({
        display_name: displayName.trim(),
        country: country.trim() || undefined,
        city: city.trim() || undefined,
        age_range: ageRange || undefined,
        current_level: currentLevel,
        learning_goal: learningGoal,
        daily_study_minutes: dailyMinutes,
        bio: bio.trim() || undefined,
      });
      await refreshAuth();
      pushToast('Profile updated!', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="User Profile"
        subtitle="Manage your SpeakFlow identity and 60-day learning preferences."
        action={
          <Link to="/settings">
            <Button variant="secondary" size="sm">
              <SettingsIcon className="h-4 w-4 text-blush-pink" />
              Language & Privacy Settings
            </Button>
          </Link>
        }
      />

      <Card tone="midnight" className="flex flex-wrap items-center gap-4 border-soft-mauve">
        {user?.avatar_url ? (
          <img
            src={user.avatar_url}
            alt={user.full_name}
            className="h-16 w-16 rounded-full border-2 border-blush-pink object-cover"
          />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-royal-plum text-xl font-bold text-ivory border-2 border-blush-pink">
            {(displayName || user?.full_name || 'S').charAt(0).toUpperCase()}
          </div>
        )}
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-ivory">{user?.full_name}</h2>
          <p className="text-sm font-medium text-ivory/80">{user?.email}</p>
          <Badge tone="blush">Google Verified Account</Badge>
        </div>
      </Card>

      <Card tone="ivory" className="border-soft-mauve">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-royal-plum">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-royal-plum">Age Range</label>
              <select
                value={ageRange}
                onChange={(e) => setAgeRange(e.target.value)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
              >
                <option value="">Prefer not to say</option>
                <option value="18-24">18–24</option>
                <option value="25-34">25–34</option>
                <option value="35-44">35–44</option>
                <option value="45+">45+</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-royal-plum">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-royal-plum">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-royal-plum">English Level</label>
              <select
                value={currentLevel}
                onChange={(e) => setCurrentLevel(e.target.value as typeof currentLevel)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
              >
                <option value="beginner">Beginner</option>
                <option value="elementary">Elementary</option>
                <option value="intermediate">Intermediate</option>
                <option value="upper_intermediate">Upper Intermediate</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-royal-plum">
                Daily Study Target
              </label>
              <select
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value) as typeof dailyMinutes)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-royal-plum">Main Goal</label>
            <input
              type="text"
              value={learningGoal}
              onChange={(e) => setLearningGoal(e.target.value)}
              className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2.5 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-royal-plum">Short Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share what motivates you to master English..."
              className="w-full rounded-xl border border-soft-mauve bg-ivory p-3 text-sm font-medium text-deep-night focus:border-blush-pink focus:outline-none"
            />
          </div>

          <Button type="submit" variant="primary" loading={saving}>
            <Save className="h-4 w-4" />
            Save Profile Changes
          </Button>
        </form>
      </Card>
    </div>
  );
};
