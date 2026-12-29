import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Sparkles, Target } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Badge, Button, Card, SpeakFlowLogo } from '../../components/ui';

export const WelcomePage: React.FC = () => {
  const { auth } = useAuth();
  const user = auth?.user;
  const profile = auth?.profile;
  const name = profile?.display_name || user?.full_name || 'Learner';

  return (
    <div className="min-h-screen bg-deep-night text-ivory flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-xl w-full animate-fade-in space-y-6">
        <div className="flex justify-center">
          <SpeakFlowLogo tone="dark" />
        </div>

        <Card tone="ivory" className="p-8 text-center space-y-6 shadow-soft border-soft-mauve">
          <div className="flex justify-center">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={name}
                className="h-20 w-20 rounded-full border-2 border-blush-pink object-cover shadow-card"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-royal-plum text-2xl font-bold text-blush-pink border-2 border-blush-pink">
                {name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Badge tone="blush">Step 4 of 4 • Ready to Begin</Badge>
            <h1 className="text-3xl font-extrabold text-royal-plum">
              Welcome to SpeakFlow, {name}!
            </h1>
            <p className="text-base font-medium text-deep-night/80">
              Your 60-day journey to confident English starts today.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-left">
            <div className="rounded-xl border border-soft-mauve bg-midnight p-3.5 text-ivory">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blush-pink">
                <Sparkles className="h-3.5 w-3.5" />
                Level
              </div>
              <p className="mt-1 text-sm font-bold capitalize text-ivory">
                {profile?.current_level.replace('_', ' ') || 'Beginner'}
              </p>
            </div>
            <div className="rounded-xl border border-soft-mauve bg-midnight p-3.5 text-ivory">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blush-pink">
                <Target className="h-3.5 w-3.5" />
                Goal
              </div>
              <p className="mt-1 text-sm font-bold text-ivory truncate">
                {profile?.learning_goal || 'Speak confidently'}
              </p>
            </div>
            <div className="rounded-xl border border-soft-mauve bg-midnight p-3.5 text-ivory">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blush-pink">
                <Clock className="h-3.5 w-3.5" />
                Daily Target
              </div>
              <p className="mt-1 text-sm font-bold text-ivory">
                {profile?.daily_study_minutes || 30} min / day
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Link to="/lessons/1" className="w-full sm:w-auto">
              <Button size="lg" variant="primary" className="w-full">
                Start Day 1
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/dashboard" className="w-full sm:w-auto">
              <Button variant="secondary" size="lg" className="w-full">
                Go to Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
};
