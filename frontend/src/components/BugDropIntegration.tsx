import React, { useEffect, useMemo } from 'react';
import { BugDrop, BugDropErrorBoundary } from '@bugdrop-js/react';
import { AlertTriangle, Bug, CheckCircle2, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Button, Card, SpeakFlowLogo } from './ui';

export const BUGDROP_ENDPOINT = (
  import.meta.env.VITE_BUGDROP_ENDPOINT || 'https://bugdrop-server.vercel.app'
)
  .trim()
  .replace(/\/+$/, '');

export const BUGDROP_PROJECT_KEY = (import.meta.env.VITE_BUGDROP_PROJECT_KEY || '').trim();

export const isBugDropConfigured = Boolean(BUGDROP_ENDPOINT && BUGDROP_PROJECT_KEY);

/**
 * Global floating BugDrop feedback & bug-reporting widget.
 * Stays cleanly disabled until VITE_BUGDROP_PROJECT_KEY is configured from bugdrop-dashboard.vercel.app.
 */
export const SpeakFlowBugDropWidget: React.FC = () => {
  const { auth } = useAuth();
  const { pushToast } = useToast();

  useEffect(() => {
    if (import.meta.env.DEV && !isBugDropConfigured) {
      console.info(
        '[SpeakFlow] BugDrop widget is awaiting VITE_BUGDROP_PROJECT_KEY in frontend/.env. Register your project at https://bugdrop-dashboard.vercel.app to enable issue reporting.'
      );
    }
  }, []);

  const defaultReporter = useMemo(() => {
    if (!auth?.user) return undefined;
    return {
      name: auth.profile?.display_name || auth.user.full_name,
      email: auth.user.email,
    };
  }, [auth]);

  const metadata = useMemo(() => {
    const data: Record<string, string | number | boolean | null> = {
      app: 'SpeakFlow',
      role: auth?.user.role || 'guest',
    };
    if (auth?.profile) {
      data.level = auth.profile.current_level;
      data.explanationLanguage = auth.profile.preferred_explanation_language;
    }
    return data;
  }, [auth]);

  if (!isBugDropConfigured) {
    return null;
  }

  const isStaff = auth?.user.role === 'admin' || auth?.user.role === 'proctor';
  const hasMobileBottomNav = Boolean(auth?.user.onboarding_completed);

  return (
    <BugDrop
      endpoint={BUGDROP_ENDPOINT}
      projectKey={BUGDROP_PROJECT_KEY}
      position="bottom-right"
      theme="light"
      accentColor="#426B8F"
      buttonLabel="Report issue"
      dialogTitle="Report an issue"
      dialogSubtitle="Help us improve SpeakFlow by sharing what happened or attaching a screenshot."
      successTitle="Thanks for letting us know!"
      successMessage="We received your SpeakFlow report and will look into it shortly."
      showReference
      showSeverity={isStaff}
      showBranding={false}
      excludePaths={['/login', '/auth/*']}
      defaultReporter={defaultReporter}
      metadata={metadata}
      renderTrigger={({ open }) => (
        <button
          type="button"
          onClick={open}
          aria-label="Report issue"
          className={`fixed right-3 lg:bottom-5 lg:right-5 z-30 inline-flex items-center gap-2 rounded-full border border-mocha/60 bg-ice-white px-3.5 py-2 text-xs font-bold text-espresso shadow-soft hover:border-steel-blue hover:bg-sky-blue/35 transition-colors cursor-pointer ${
            hasMobileBottomNav ? 'bottom-20' : 'bottom-4'
          }`}
        >
          <Bug className="h-3.5 w-3.5 text-steel-blue" />
          <span className="hidden sm:inline">Report issue</span>
          <span className="sm:hidden">Issue</span>
        </button>
      )}
      onSuccess={(result) => {
        pushToast(`Issue report sent! Reference: ${result.id}`, 'success');
      }}
      onError={(error) => {
        pushToast(error.message || 'Could not send report right now.');
      }}
    />
  );
};

/**
 * Top-level React ErrorBoundary wired to BugDrop with SpeakFlow's 5-colour recovery UI.
 */
export const SpeakFlowErrorBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!isBugDropConfigured) {
    return <>{children}</>;
  }

  return (
    <BugDropErrorBoundary
      endpoint={BUGDROP_ENDPOINT}
      projectKey={BUGDROP_PROJECT_KEY}
      metadata={{ app: 'SpeakFlow' }}
      fallback={({ reset, report, reporting, reported, reportError }) => (
        <div className="min-h-screen bg-ice-white text-espresso flex items-center justify-center p-4 sm:p-8">
          <div className="max-w-md w-full space-y-6">
            <div className="flex justify-center">
              <SpeakFlowLogo tone="light" />
            </div>

            <Card tone="ice" className="p-8 text-center space-y-5 border-mocha/60 shadow-soft">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-blue/35 border border-sky-blue text-steel-blue">
                <AlertTriangle className="h-6 w-6" />
              </div>

              <div className="space-y-2">
                <h1 className="text-xl font-extrabold text-espresso">Something went wrong</h1>
                <p className="text-sm font-medium text-steel-blue leading-relaxed">
                  An unexpected error occurred on this page. You can reload the screen or send a
                  diagnostic report directly to the SpeakFlow team.
                </p>
              </div>

              {reportError && (
                <p className="rounded-xl border border-mocha bg-ice-white p-3 text-xs font-semibold text-espresso">
                  {reportError}
                </p>
              )}

              {reported ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-sky-blue bg-sky-blue/25 px-4 py-2.5 text-xs font-bold text-espresso">
                  <CheckCircle2 className="h-4 w-4 text-steel-blue" />
                  Crash report sent! Thank you.
                </div>
              ) : null}

              <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                <Button
                  type="button"
                  variant="primary"
                  loading={reporting}
                  disabled={reported}
                  onClick={() => void report()}
                >
                  <Send className="h-4 w-4" />
                  {reported ? 'Reported' : 'Report Error'}
                </Button>
                <Button type="button" variant="secondary" onClick={reset}>
                  <RefreshCw className="h-4 w-4" />
                  Try Again
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}
    >
      {children}
    </BugDropErrorBoundary>
  );
};
