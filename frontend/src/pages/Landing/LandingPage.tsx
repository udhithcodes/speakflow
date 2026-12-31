import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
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
      desc: 'Practice real-world sentences aloud from Day 1 with private audio recording and playback.',
    },
    {
      icon: BookOpen,
      title: 'Guided Sentence Practice',
      desc: 'Learn practical vocabulary and everyday grammar through real conversation examples.',
    },
    {
      icon: Languages,
      title: 'Simple English + Tamil Meanings',
      desc: 'Learn in easy English with helpful Tamil meanings for vocabulary words and example sentences.',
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
    <div className="min-h-screen bg-ice-white text-espresso flex flex-col">
      {/* Header — Dark Espresso */}
      <header className="sticky top-0 z-20 border-b border-mocha/50 bg-espresso">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <SpeakFlowLogo tone="dark" />
          <div className="flex items-center gap-6">
            <a
              href="#features"
              className="hidden md:inline-block text-sm font-semibold text-ice-white hover:text-sky-blue transition-colors"
            >
              Learning Labs
            </a>
            <a
              href="#curriculum"
              className="hidden sm:inline-block text-sm font-semibold text-ice-white hover:text-sky-blue transition-colors"
            >
              60-Day Roadmap
            </a>
            <Link to={primaryHref}>
              <Button size="sm" variant="highlight">
                {isAuthenticated ? 'Open SpeakFlow' : 'Continue with Google'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero — Ice White */}
        <section className="bg-ice-white border-b border-mocha/35">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7 space-y-6 animate-fade-in">
                <div className="inline-flex items-center gap-2 rounded-full border border-sky-blue bg-sky-blue/35 px-3.5 py-1.5 text-xs font-bold text-espresso">
                  SpeakFlow – 60 Days to Confident English
                </div>
                <h1 className="text-4xl font-extrabold tracking-tight text-espresso sm:text-5xl leading-tight">
                  Understand English already? Start speaking it with{' '}
                  <span className="inline-block rounded-xl bg-sky-blue px-2.5 py-0.5 text-espresso">
                    calm confidence.
                  </span>
                </h1>
                <p className="max-w-2xl text-base sm:text-lg font-medium text-steel-blue leading-relaxed">
                  SpeakFlow turns passive English knowledge into natural everyday speech through 60
                  daily communication lessons, interactive speaking and listening labs, practical
                  writing practice, and real learner conversation rooms.
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <Link to={primaryHref}>
                    <Button size="lg" variant="primary">
                      {isAuthenticated ? 'Go to Dashboard' : 'Start Your 60-Day Journey'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <a href="#features">
                    <Button
                      variant="secondary"
                      size="lg"
                      className="border-espresso text-espresso"
                    >
                      Explore Learning Labs
                    </Button>
                  </a>
                </div>
                <div className="flex flex-wrap gap-6 pt-3 text-sm font-semibold text-espresso">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-steel-blue" />
                    Zero rote grammar overload
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-steel-blue" />
                    Private voice recordings you control
                  </span>
                </div>
              </div>

              {/* Learning Preview Card — Ice White */}
              <div className="lg:col-span-5">
                <Card tone="ice" className="p-7 shadow-soft space-y-5 border-mocha/60">
                  <div className="flex items-center justify-between">
                    <Badge tone="sky">Day 1 Preview</Badge>
                    <span className="text-xs font-bold text-steel-blue">
                      25 min speaking flow
                    </span>
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-espresso">
                      Introducing Yourself Naturally
                    </h2>
                    <p className="mt-1 text-sm font-medium text-steel-blue">
                      Say who you are, where you’re from, and what you do—without translating in your
                      head.
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-steel-blue">
                      Natural Example
                    </p>
                    <p className="text-sm font-bold text-espresso">
                      “Hi, I’m Karthik from Madurai. I work as a software tester, and I love weekend
                      cycling.”
                    </p>
                    <p className="text-xs font-medium text-espresso/85">
                      Tamil example explanation: “Myself Karthik” என்பதற்குப் பதிலாக “I’m Karthik”
                      என்பது இயல்பானது.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-xl bg-ice-white p-3 border border-mocha/50 text-espresso">
                      <Mic className="mx-auto h-4 w-4 text-steel-blue" />
                      <span className="mt-1 block text-xs font-bold">Speak</span>
                    </div>
                    <div className="rounded-xl bg-ice-white p-3 border border-mocha/50 text-espresso">
                      <Headphones className="mx-auto h-4 w-4 text-steel-blue" />
                      <span className="mt-1 block text-xs font-bold">Listen</span>
                    </div>
                    <div className="rounded-xl bg-ice-white p-3 border border-mocha/50 text-espresso">
                      <PenTool className="mx-auto h-4 w-4 text-steel-blue" />
                      <span className="mt-1 block text-xs font-bold">Write</span>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* Pillars — Soft Ice White & Sky Tint */}
        <section id="features" className="bg-sky-blue/10 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-10 max-w-2xl">
              <Badge tone="steel" className="mb-3">
                SpeakFlow Method
              </Badge>
              <h2 className="text-2xl font-bold text-espresso sm:text-3xl">
                Built around real communication, not memorizing rules
              </h2>
              <p className="mt-2 text-sm sm:text-base font-medium text-steel-blue">
                Every lab reinforces speaking confidence, listening clarity, and natural sentence
                structure.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {pillars.map((item) => {
                const Icon = item.icon;
                return (
                  <Card
                    key={item.title}
                    tone="ice"
                    className="space-y-3 border-mocha/50 hover:border-steel-blue"
                  >
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-blue/40 border border-sky-blue text-steel-blue">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-lg font-bold text-espresso">{item.title}</h3>
                    <p className="text-sm font-medium text-steel-blue leading-relaxed">
                      {item.desc}
                    </p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 60-Day Levels — Dark Espresso Showcase */}
        <section id="curriculum" className="bg-espresso border-t border-mocha/50 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-2xl font-bold text-ice-white sm:text-3xl">
                  Your 6-Level, 60-Day Curriculum
                </h2>
                <p className="mt-1 text-sm font-medium text-sky-blue">
                  Ten focused days per stage—progressing from foundational comfort to workplace
                  mastery.
                </p>
              </div>
              <Link to={primaryHref}>
                <Button variant="highlight" size="sm">
                  Begin Day 1
                </Button>
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {levels.map((lvl) => (
                <Card
                  key={lvl.num}
                  tone="steel"
                  className="space-y-2.5 border-mocha/60 bg-steel-blue/25"
                >
                  <div className="flex items-center justify-between">
                    <Badge tone="sky">Level {lvl.num}</Badge>
                    <span className="text-xs font-bold text-sky-blue">{lvl.days}</span>
                  </div>
                  <h3 className="text-lg font-bold text-ice-white">{lvl.title}</h3>
                </Card>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer — Dark Espresso */}
      <footer className="border-t border-mocha/50 bg-espresso py-7">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 text-xs font-semibold text-ice-white">
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-sky-blue" />
            <span>SpeakFlow – 60 Days to Confident English</span>
            <span className="text-mocha hidden sm:inline">• Built for daily fluency</span>
          </span>
          <div className="flex items-center gap-5 text-ice-white/85">
            <button
              type="button"
              onClick={() => setPolicyModal('terms')}
              className="hover:text-sky-blue underline cursor-pointer transition-colors"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setPolicyModal('privacy')}
              className="hover:text-sky-blue underline cursor-pointer transition-colors"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>

      {policyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/75 p-4">
          <Card tone="ice" className="max-w-lg w-full space-y-4 shadow-soft border-mocha">
            <h3 className="text-xl font-bold text-espresso">
              {policyModal === 'terms' ? 'SpeakFlow Terms of Service' : 'SpeakFlow Privacy Policy'}
            </h3>
            <p className="text-sm font-medium text-steel-blue leading-relaxed">
              {policyModal === 'terms'
                ? 'SpeakFlow is an educational English communication platform. Respect fellow learners in Conversation Rooms, avoid sharing harmful content, and use SpeakFlow for constructive personal learning.'
                : 'SpeakFlow signs you in using Google OpenID Connect (only openid, email, and profile). Voice recordings require explicit consent, are stored privately, and can be deleted individually or with your full account at any time.'}
            </p>
            <div className="flex justify-end">
              <Button size="sm" variant="primary" onClick={() => setPolicyModal(null)}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
