import React, { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { speakflowApi } from '../../services/api';
import { Button, Card, ServiceNotice, SpeakFlowLogo } from '../../components/ui';

export const LoginPage: React.FC = () => {
  const { isAuthenticated, auth, integrations } = useAuth();
  const [params] = useSearchParams();
  const [policyType, setPolicyType] = useState<'terms' | 'privacy' | null>(null);
  const authError = params.get('error');

  if (isAuthenticated && auth) {
    return (
      <Navigate
        to={auth.user.onboarding_completed ? '/dashboard' : '/onboarding'}
        replace
      />
    );
  }

  const handleGoogleSignIn = () => {
    window.location.href = speakflowApi.getGoogleLoginUrl();
  };

  return (
    <div className="min-h-screen bg-ice-white text-espresso flex flex-col justify-between p-4 sm:p-8">
      <div className="flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-espresso hover:text-steel-blue transition-colors"
        >
          <ArrowLeft className="h-4 w-4 text-steel-blue" />
          Back to home
        </Link>
        <SpeakFlowLogo tone="light" />
      </div>

      <div className="mx-auto w-full max-w-md my-10 animate-fade-in">
        <Card tone="ice" className="p-8 shadow-soft space-y-6 border-mocha/60">
          <div className="flex flex-col items-center text-center space-y-3">
            <SpeakFlowLogo compact tone="light" />
            <div>
              <h1 className="text-2xl font-bold text-espresso">Welcome to SpeakFlow</h1>
              <p className="mt-1 text-sm font-medium text-steel-blue">
                Start your 60-day English journey
              </p>
            </div>
          </div>

          {authError && <ServiceNotice title="Sign-in Notice" message={authError} />}

          {integrations && !integrations.google_oauth_configured && (
            <ServiceNotice
              title="Google OAuth Configuration Required"
              message="Google sign-in is wired to real OpenID Connect authentication and requires backend OAuth credentials before redirecting."
              envHint="GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI"
            />
          )}

          <div className="space-y-4">
            <Button
              type="button"
              size="lg"
              variant="primary"
              className="w-full"
              onClick={handleGoogleSignIn}
              disabled={integrations ? !integrations.google_oauth_configured : false}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.98h5.27c-.23 1.24-.94 2.29-1.99 2.99v2.48h3.22c1.89-1.74 2.97-4.3 2.97-7.35 0-.69-.06-1.36-.3-2.1zM12.18 22c2.7 0 4.96-.89 6.62-2.42l-3.22-2.48c-.9.6-2.04.96-3.4.96-2.61 0-4.83-1.76-5.62-4.13H3.24v2.56A9.99 9.99 0 0 0 12.18 22zM6.56 13.93A5.97 5.97 0 0 1 6.24 12c0-.67.12-1.32.32-1.93V7.51H3.24A9.99 9.99 0 0 0 2.18 12c0 1.61.39 3.14 1.06 4.49l3.32-2.56zM12.18 5.94c1.47 0 2.79.5 3.83 1.5l2.87-2.87C17.13 2.94 14.87 2 12.18 2A9.99 9.99 0 0 0 3.24 7.51l3.32 2.56c.79-2.37 3.01-4.13 5.62-4.13z"
                />
              </svg>
              Continue with Google
            </Button>

            <div className="flex items-start gap-2.5 rounded-xl bg-sky-blue/25 p-3.5 border border-sky-blue text-xs font-medium text-espresso">
              <ShieldCheck className="h-4 w-4 shrink-0 text-steel-blue mt-0.5" />
              <span>
                SpeakFlow requests only your basic Google identity (name, email, profile photo). We
                never access Drive, Gmail, or Contacts.
              </span>
            </div>
          </div>

          <p className="text-center text-xs font-medium text-steel-blue">
            By continuing, you agree to SpeakFlow’s{' '}
            <button
              type="button"
              onClick={() => setPolicyType('terms')}
              className="font-bold text-espresso hover:text-steel-blue underline cursor-pointer"
            >
              Terms
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => setPolicyType('privacy')}
              className="font-bold text-espresso hover:text-steel-blue underline cursor-pointer"
            >
              Privacy Policy
            </button>
            .
          </p>
        </Card>
      </div>

      <div className="text-center text-xs font-semibold text-mocha">
        SpeakFlow – 60 Days to Confident English
      </div>

      {policyType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/75 p-4">
          <Card tone="ice" className="max-w-md w-full space-y-4 border-mocha">
            <h2 className="text-lg font-bold text-espresso">
              {policyType === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
            </h2>
            <p className="text-sm font-medium text-steel-blue leading-relaxed">
              {policyType === 'terms'
                ? 'Use SpeakFlow respectfully across all solo labs and human conversation rooms. You control your study schedule and may delete your account anytime.'
                : 'Google OAuth only retrieves your OpenID identifier, email, name, and profile picture. Your speaking recordings stay private and can be deleted whenever you choose.'}
            </p>
            <div className="flex justify-end">
              <Button size="sm" variant="primary" onClick={() => setPolicyType(null)}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
