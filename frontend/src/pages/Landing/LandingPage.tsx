import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Compass,
  Headphones,
  Languages,
  Mic,
  PenTool,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Badge, Button, Card, SpeakFlowLogo } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';

export const LandingPage: React.FC = () => {
  const { isAuthenticated, auth } = useAuth();
  const [policyModal, setPolicyModal] = useState<'terms' | 'privacy' | null>(null);

  const primaryHref = isAuthenticated
    ? auth?.user.onboarding_completed
      ? '/dashboard'
      : '/onboarding'
    : '/login';

  const levels = [
    { num: '1', days: 'Days 1–10', title: 'English Foundations' },
    { num: '2', days: 'Days 11–20', title: 'Everyday Communication' },
    { num: '3', days: 'Days 21–30', title: 'Think & Speak in English' },
    { num: '4', days: 'Days 31–40', title: 'Communication Confidence' },
    { num: '5', days: 'Days 41–50', title: 'Professional English' },
    { num: '6', days: 'Days 51–60', title: 'Real-World English Mastery' },
  ];

  const pillars = [
    {
      icon: Mic,
      title: 'Speaking-First Daily Practice',
      desc: 'Practice real-world sentences aloud from Day 1 with private audio recording and structured fluency feedback.',
    },
    {
      icon: Bot,
      title: 'Patient AI English Tutor',
      desc: 'Have natural back-and-forth conversations one question at a time with gentle grammar improvements.',
    },
    {
      icon: Languages,
      title: 'English + Tamil Guidance',
      desc: 'Switch seamlessly between pure English explanations and helpful Tamil clarity whenever you need support.',
    },
    {
      icon: Headphones,
      title: 'Listening & Writing Labs',
      desc: 'Train your ear across speeds and rewrite everyday emails and paragraphs with clear explanations.',
    },
    {
      icon: Users,
      title: 'Human Conversation Rooms',
      desc: 'Practice live with fellow learners in safe, moderated 1-on-1 and topic-based discussion rooms.',
    },
    {
      icon: Compass,
      title: '60-Day Guided Roadmap',
      desc: 'Move step-by-step from simple self-introductions to workplace meetings, client calls, and mock interviews.',
    },
  ];

  return (
    <div className="min-h-screen bg-cream text-primary flex flex-col">
      <header className="sticky top-0 z-20 border-b border-muted-sage bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <SpeakFlowLogo />
          <div className="flex items-center gap-3">
            <a
              href="#curriculum"
              className="hidden sm:inline-block text-sm font-semibold text-primary hover:text-secondary"
            >
              60-Day Roadmap
            </a>
            <Link to={primaryHref}>
              <Button size="sm">
                {isAuthenticated ? 'Open SpeakFlow' : 'Continue with Google'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-6 animate-fade-in">
              <Badge tone="soft">60 Days to Confident English • English + தமிழ்</Badge>
              <h1 className="text-4xl font-extrabold tracking-tight text-primary sm:text-5xl leading-tight">
                Understand English already? Start speaking it with calm confidence.
              </h1>
              <p className="max-w-2xl text-base sm:text-lg font-medium text-secondary leading-relaxed">
                SpeakFlow turns passive English knowledge into natural everyday speech—through 60
                daily communication lessons, an encouraging AI Tutor, interactive speaking and
                listening labs, and real learner conversation rooms.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link to={primaryHref}>
                  <Button size="lg">
                    {isAuthenticated ? 'Go to Dashboard' : 'Start Your 60-Day Journey'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <a href="#features">
                  <Button variant="outline" size="lg">
                    Explore Learning Labs
                  </Button>
                </a>
              </div>
              <div className="flex flex-wrap gap-6 pt-3 text-sm font-semibold text-primary">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-secondary" />
                  Zero rote grammar overload
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-secondary" />
                  Private voice recordings you control
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Card tone="warm" className="p-7 shadow-soft space-y-5">
                <div className="flex items-center justify-between">
                  <Badge tone="primary">Day 1 Preview</Badge>
                  <span className="text-xs font-semibold text-secondary">25 min speaking flow</span>
                </div>
                <div>
                  <h2 className="text-xl font-bold text-primary">Introducing Yourself Naturally</h2>
                  <p className="mt-1 text-sm font-medium text-secondary">
                    Say who you are, where you’re from, and what you do—without translating in your head.
                  </p>
                </div>
                <div className="rounded-2xl border border-muted-sage bg-cream p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                    AI Tutor Example
                  </p>
                  <p className="text-sm font-semibold text-primary">
                    “Hi, I’m Karthik from Madurai. I work as a software tester, and I love weekend cycling.”
                  </p>
                  <p className="text-xs font-medium text-secondary">
                    தமிழ் விளக்கம்: “Myself Karthik” என்பதற்குப் பதிலாக “I’m Karthik” என்பது இயல்பானது.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-soft-teal/40 p-3 border border-muted-sage">
                    <Mic className="mx-auto h-4 w-4 text-primary" />
                    <span className="mt-1 block text-xs font-bold">Speak</span>
                  </div>
                  <div className="rounded-2xl bg-soft-teal/40 p-3 border border-muted-sage">
                    <Headphones className="mx-auto h-4 w-4 text-primary" />
                    <span className="mt-1 block text-xs font-bold">Listen</span>
                  </div>
                  <div className="rounded-2xl bg-soft-teal/40 p-3 border border-muted-sage">
                    <PenTool className="mx-auto h-4 w-4 text-primary" />
                    <span className="mt-1 block text-xs font-bold">Write</span>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section id="features" className="border-t border-muted-sage bg-warm-neutral/40 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-10 max-w-2xl">
              <h2 className="text-2xl font-bold text-primary sm:text-3xl">
                Built around real communication, not memorizing rules
              </h2>
              <p className="mt-2 text-sm sm:text-base font-medium text-secondary">
                Every lab reinforces speaking confidence, listening clarity, and natural sentence structure.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {pillars.map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.title} tone="cream" className="space-y-3">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-soft-teal/45 border border-muted-sage text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-lg font-bold text-primary">{item.title}</h3>
                    <p className="text-sm font-medium text-secondary leading-relaxed">{item.desc}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 60-Day Levels */}
        <section id="curriculum" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-primary sm:text-3xl">
                Your 6-Level, 60-Day Curriculum
              </h2>
              <p className="mt-1 text-sm font-medium text-secondary">
                Ten focused days per stage—progressing from foundational comfort to workplace mastery.
              </p>
            </div>
            <Link to={primaryHref}>
              <Button variant="secondary" size="sm">
                Begin Day 1
              </Button>
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {levels.map((lvl) => (
              <Card key={lvl.num} tone="warm" className="space-y-2">
                <div className="flex items-center justify-between">
                  <Badge tone="primary">Level {lvl.num}</Badge>
                  <span className="text-xs font-bold text-secondary">{lvl.days}</span>
                </div>
                <h3 className="text-lg font-bold text-primary">{lvl.title}</h3>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-muted-sage bg-warm-neutral/50 py-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 text-xs font-semibold text-secondary">
          <span>SpeakFlow – 60 Days to Confident English</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setPolicyModal('terms')}
              className="hover:text-primary underline cursor-pointer"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setPolicyModal('privacy')}
              className="hover:text-primary underline cursor-pointer"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>

      {policyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-primary/40 p-4">
          <Card tone="cream" className="max-w-lg w-full space-y-4 shadow-soft">
            <h3 className="text-xl font-bold text-primary">
              {policyModal === 'terms' ? 'SpeakFlow Terms of Service' : 'SpeakFlow Privacy Policy'}
            </h3>
            <p className="text-sm font-medium text-secondary leading-relaxed">
              {policyModal === 'terms'
                ? 'SpeakFlow is an educational English communication platform. Respect fellow learners in Conversation Rooms, avoid sharing harmful content, and use SpeakFlow for constructive personal learning.'
                : 'SpeakFlow signs you in using Google OpenID Connect (only openid, email, and profile). Voice recordings require explicit consent, are stored privately, and can be deleted individually or with your full account at any time.'}
            </p>
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setPolicyModal(null)}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
