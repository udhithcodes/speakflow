import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, SpeakFlowLogo } from '../../components/ui';

export const OnboardingPage: React.FC = () => {
  const { auth, refreshAuth } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);

  const [displayName, setDisplayName] = useState(
    auth?.profile.display_name || auth?.user.first_name || auth?.user.full_name || ''
  );
  const [ageRange, setAgeRange] = useState(auth?.profile.age_range || '');
  const [country, setCountry] = useState(auth?.profile.country || 'India');
  const [city, setCity] = useState(auth?.profile.city || '');

  const [currentLevel, setCurrentLevel] = useState(auth?.profile.current_level || 'beginner');
  const [learningGoal, setLearningGoal] = useState(
    auth?.profile.learning_goal || 'Speak English confidently'
  );
  const [explanationLanguage, setExplanationLanguage] = useState(
    auth?.profile.preferred_explanation_language || 'english'
  );
  const [dailyMinutes, setDailyMinutes] = useState<15 | 30 | 45 | 60>(
    auth?.profile.daily_study_minutes || 30
  );
  const [focusSkill, setFocusSkill] = useState(auth?.profile.focus_skill || 'speaking');

  const handlePersonalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !country.trim()) {
      pushToast('Please enter your display name and country.');
      return;
    }
    setSaving(true);
    try {
      await speakflowApi.saveOnboardingPersonal({
        display_name: displayName.trim(),
        age_range: ageRange || undefined,
        country: country.trim(),
        city: city.trim() || undefined,
      });
      await refreshAuth();
      setStep(2);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLearningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await speakflowApi.saveOnboardingLearning({
        current_level: currentLevel,
        learning_goal: learningGoal,
        preferred_explanation_language: explanationLanguage,
        daily_study_minutes: dailyMinutes,
        focus_skill: focusSkill,
      });
      await refreshAuth();
      navigate('/onboarding/assessment');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-ice-white text-espresso">
      <div className="bg-espresso border-b border-mocha/50 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <SpeakFlowLogo tone="dark" />
          <Badge tone="sky">Step {step} of 4</Badge>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 space-y-6 animate-fade-in">
        {step === 1 ? (
          <Card tone="ice" className="p-6 sm:p-8 space-y-6 border-mocha/60 shadow-soft">
            <div>
              <h1 className="text-2xl font-bold text-espresso">Confirm your personal profile</h1>
              <p className="mt-1 text-sm font-medium text-steel-blue">
                We pre-filled what Google shared and never assume details like age or city.
              </p>
            </div>

            <div className="flex items-center gap-4 rounded-xl border border-sky-blue bg-sky-blue/25 p-4 text-espresso">
              {auth?.user.avatar_url ? (
                <img
                  src={auth.user.avatar_url}
                  alt={auth.user.full_name}
                  className="h-14 w-14 rounded-full border-2 border-steel-blue object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-steel-blue text-lg font-bold text-ice-white border-2 border-sky-blue">
                  {(auth?.user.full_name || 'S').charAt(0)}
                </div>
              )}
              <div>
                <p className="font-bold text-espresso">{auth?.user.full_name}</p>
                <p className="text-sm font-semibold text-steel-blue">{auth?.user.email}</p>
              </div>
            </div>

            <form onSubmit={handlePersonalSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-bold text-espresso">
                  Preferred display name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-mocha bg-ice-white px-4 py-2.5 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-bold text-espresso">Country</label>
                  <input
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g., India"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-4 py-2.5 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-bold text-espresso">
                    City (optional)
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g., Chennai"
                    className="w-full rounded-xl border border-mocha bg-ice-white px-4 py-2.5 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-bold text-espresso">
                  Age range (optional)
                </label>
                <select
                  value={ageRange}
                  onChange={(e) => setAgeRange(e.target.value)}
                  className="w-full rounded-xl border border-mocha bg-ice-white px-4 py-2.5 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                >
                  <option value="">Prefer not to say</option>
                  <option value="18-24">18–24</option>
                  <option value="25-34">25–34</option>
                  <option value="35-44">35–44</option>
                  <option value="45+">45+</option>
                </select>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" variant="primary" loading={saving}>
                  Continue to Learning Goals
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </Card>
        ) : (
          <Card tone="ice" className="p-6 sm:p-8 space-y-6 border-mocha/60 shadow-soft">
            <div>
              <h1 className="text-2xl font-bold text-espresso">Personalize your 60-day plan</h1>
              <p className="mt-1 text-sm font-medium text-steel-blue">
                Choose how lessons and explanations adapt to you. You can update these anytime.
              </p>
            </div>

            <form onSubmit={handleLearningSubmit} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-bold text-espresso">
                  1. What is your current English level?
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'beginner', label: 'Beginner' },
                    { id: 'elementary', label: 'Elementary' },
                    { id: 'intermediate', label: 'Intermediate' },
                    { id: 'upper_intermediate', label: 'Upper Intermediate' },
                  ].map((opt) => (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => setCurrentLevel(opt.id as typeof currentLevel)}
                      className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-all cursor-pointer ${
                        currentLevel === opt.id
                          ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                          : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-espresso">
                  2. What is your main learning goal?
                </label>
                <select
                  value={learningGoal}
                  onChange={(e) => setLearningGoal(e.target.value)}
                  className="w-full rounded-xl border border-mocha bg-ice-white px-4 py-2.5 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                >
                  <option>Speak English confidently</option>
                  <option>Improve daily conversations</option>
                  <option>Prepare for interviews</option>
                  <option>Improve workplace communication</option>
                  <option>Improve pronunciation</option>
                  <option>Improve overall English communication</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-espresso">
                  3. Preferred explanation language
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: 'english', label: 'English Only' },
                    { id: 'tamil', label: 'English + Tamil Meanings' },
                  ].map((lang) => (
                    <button
                      type="button"
                      key={lang.id}
                      onClick={() => setExplanationLanguage(lang.id as typeof explanationLanguage)}
                      className={`rounded-xl border px-4 py-3 text-sm font-semibold cursor-pointer ${
                        explanationLanguage === lang.id
                          ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                          : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-bold text-espresso">
                    4. Daily study time
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([15, 30, 45, 60] as const).map((mins) => (
                      <button
                        type="button"
                        key={mins}
                        onClick={() => setDailyMinutes(mins)}
                        className={`rounded-xl border py-2 text-sm font-semibold cursor-pointer ${
                          dailyMinutes === mins
                            ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                            : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                        }`}
                      >
                        {mins} min
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-bold text-espresso">
                    5. Priority skill
                  </label>
                  <select
                    value={focusSkill}
                    onChange={(e) => setFocusSkill(e.target.value as typeof focusSkill)}
                    className="w-full rounded-xl border border-mocha bg-ice-white px-4 py-2.5 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
                  >
                    <option value="speaking">Speaking</option>
                    <option value="listening">Listening</option>
                    <option value="grammar">Grammar</option>
                    <option value="vocabulary">Vocabulary</option>
                    <option value="writing">Writing</option>
                    <option value="all">All skills</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="secondary" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit" variant="primary" loading={saving}>
                  <CheckCircle2 className="h-4 w-4" />
                  Continue to Quick Check-In
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
};
