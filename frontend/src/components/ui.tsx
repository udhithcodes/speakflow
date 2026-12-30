import React from 'react';
import { Loader2, MessageSquareText, Volume2 } from 'lucide-react';

export const SpeakFlowLogo: React.FC<{
  compact?: boolean;
  tone?: 'dark' | 'light';
}> = ({ compact = false, tone = 'dark' }) => {
  const isDarkSurface = tone === 'dark';
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-card ${
          isDarkSurface
            ? 'bg-royal-plum border-soft-mauve text-ivory'
            : 'bg-royal-plum border-soft-mauve text-ivory'
        }`}
      >
        <MessageSquareText className="h-5 w-5 text-blush-pink" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <span
            className={`block text-lg font-bold tracking-tight ${
              isDarkSurface ? 'text-ivory' : 'text-royal-plum'
            }`}
          >
            SpeakFlow
          </span>
          <span
            className={`block text-xs font-medium ${
              isDarkSurface ? 'text-ivory/75' : 'text-soft-mauve'
            }`}
          >
            60 Days to Confident English
          </span>
        </div>
      )}
    </div>
  );
};

interface CardProps {
  children: React.ReactNode;
  className?: string;
  tone?: 'ivory' | 'midnight' | 'plum' | 'night';
}

export const Card: React.FC<CardProps> = ({ children, className = '', tone = 'ivory' }) => {
  const toneClass = {
    ivory: 'bg-ivory border-soft-mauve/60 text-deep-night',
    midnight: 'bg-midnight border-soft-mauve text-ivory',
    plum: 'bg-royal-plum border-soft-mauve text-ivory',
    night: 'bg-deep-night border-soft-mauve text-ivory',
  }[tone];

  return (
    <div className={`rounded-2xl border p-6 shadow-card transition-all ${toneClass} ${className}`}>
      {children}
    </div>
  );
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'outlineDark' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  ...rest
}) => {
  const variantClasses = {
    primary:
      'bg-blush-pink text-deep-night border border-blush-pink hover:bg-soft-mauve hover:text-ivory hover:border-soft-mauve active:bg-royal-plum active:text-ivory focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-pink shadow-card',
    secondary:
      'bg-royal-plum text-ivory border border-soft-mauve hover:bg-soft-mauve hover:text-ivory active:bg-midnight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-pink',
    outline:
      'bg-ivory text-deep-night border border-soft-mauve hover:bg-royal-plum hover:text-ivory hover:border-royal-plum focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-pink',
    outlineDark:
      'bg-transparent text-ivory border border-soft-mauve hover:bg-royal-plum hover:border-blush-pink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-pink',
    ghost:
      'bg-transparent text-royal-plum hover:bg-royal-plum/10 border border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-pink',
  }[variant];

  const sizeClasses = {
    sm: 'px-3.5 py-2 text-xs rounded-xl',
    md: 'px-5 py-2.5 text-sm rounded-xl',
    lg: 'px-6 py-3.5 text-base rounded-xl',
  }[size];

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'blush' | 'plum' | 'mauve' | 'midnight' | 'ivory';
  className?: string;
}> = ({ children, tone = 'plum', className = '' }) => {
  const toneClasses = {
    blush: 'bg-blush-pink text-deep-night border border-blush-pink',
    plum: 'bg-royal-plum text-ivory border border-soft-mauve',
    mauve: 'bg-soft-mauve text-ivory border border-soft-mauve',
    midnight: 'bg-midnight text-ivory border border-soft-mauve',
    ivory: 'bg-ivory text-royal-plum border border-soft-mauve',
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${toneClasses} ${className}`}
    >
      {children}
    </span>
  );
};

export const ProgressBar: React.FC<{
  value: number;
  label?: string;
  showPercent?: boolean;
  tone?: 'plum' | 'mauve' | 'blush';
  surface?: 'light' | 'dark';
}> = ({ value, label, showPercent = true, tone = 'plum', surface = 'light' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const fillClass = {
    plum: 'bg-royal-plum',
    mauve: 'bg-soft-mauve',
    blush: 'bg-blush-pink',
  }[tone];
  const trackClass = surface === 'dark' ? 'bg-deep-night/80' : 'bg-royal-plum/15';
  const labelColor = surface === 'dark' ? 'text-ivory' : 'text-deep-night';
  const pctColor = surface === 'dark' ? 'text-blush-pink' : 'text-royal-plum';

  return (
    <div className="space-y-1.5">
      {(label || showPercent) && (
        <div className={`flex items-center justify-between text-xs font-semibold ${labelColor}`}>
          <span>{label}</span>
          {showPercent && <span className={pctColor}>{clamped}%</span>}
        </div>
      )}
      <div className={`h-2.5 w-full overflow-hidden rounded-full ${trackClass}`}>
        <div
          className={`h-full rounded-full transition-all duration-500 ${fillClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-soft-mauve/40 pb-5">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-royal-plum sm:text-3xl">{title}</h1>
      {subtitle && (
        <p className="mt-1 text-sm font-medium text-deep-night/80 sm:text-base">{subtitle}</p>
      )}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{
  label?: string;
  compact?: boolean;
  fullscreen?: boolean;
}> = ({ label = 'Preparing your SpeakFlow space...', compact = false, fullscreen = false }) => {
  const waveHeights = ['h-3', 'h-5', 'h-7', 'h-4', 'h-6'];

  if (compact) {
    return (
      <div className="rounded-2xl border border-soft-mauve/70 bg-midnight p-5 text-ivory shadow-card space-y-3 animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="flex h-9 items-end gap-1 rounded-xl bg-royal-plum px-2.5 py-2 border border-blush-pink/50">
            {waveHeights.map((h, i) => (
              <span
                key={i}
                className={`speakflow-wave-bar w-1 rounded-full bg-blush-pink ${h}`}
                style={{ animationDelay: `${i * 110}ms` }}
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ivory truncate">{label}</p>
            <p className="text-[11px] font-medium text-blush-pink">
              SpeakFlow • 60 Days to Confident English
            </p>
          </div>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-deep-night border border-soft-mauve/40">
          <div className="speakflow-glide-bar h-full w-2/5 rounded-full bg-blush-pink" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`space-y-6 animate-fade-in ${
        fullscreen ? 'mx-auto w-full max-w-4xl px-4 py-12' : ''
      }`}
    >
      {/* Sleek Branded Voice-Wave Loader Header */}
      <div className="rounded-2xl border border-soft-mauve bg-midnight p-6 text-ivory shadow-soft space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 items-end gap-1 rounded-xl bg-royal-plum px-3 py-2.5 border border-blush-pink/60">
              {waveHeights.map((h, i) => (
                <span
                  key={i}
                  className={`speakflow-wave-bar w-1.5 rounded-full bg-blush-pink ${h}`}
                  style={{ animationDelay: `${i * 120}ms` }}
                />
              ))}
            </div>
            <div>
              <p className="text-base font-extrabold text-ivory">{label}</p>
              <p className="text-xs font-semibold text-blush-pink">
                Syncing your lessons &amp; progress...
              </p>
            </div>
          </div>
          <span className="rounded-full border border-soft-mauve bg-royal-plum px-3 py-1 text-[11px] font-bold text-ivory">
            SpeakFlow
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-deep-night border border-soft-mauve/50">
          <div className="speakflow-glide-bar h-full w-1/3 rounded-full bg-blush-pink" />
        </div>
      </div>

      {/* Calibrated Skeleton Layout Preview */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-soft-mauve/50 bg-midnight p-6 space-y-4">
          <div className="speakflow-shimmer-dark h-4 w-32 rounded-full" />
          <div className="speakflow-shimmer-dark h-7 w-3/4 rounded-xl" />
          <div className="speakflow-shimmer-dark h-4 w-1/2 rounded-full" />
          <div className="pt-2 flex gap-3">
            <div className="speakflow-shimmer-dark h-10 w-36 rounded-xl" />
            <div className="speakflow-shimmer-dark h-10 w-32 rounded-xl" />
          </div>
        </div>
        <div className="lg:col-span-5 rounded-2xl border border-soft-mauve/50 bg-ivory p-6 space-y-3">
          <div className="speakflow-shimmer h-5 w-40 rounded-full" />
          <div className="speakflow-shimmer h-3 w-full rounded-full" />
          <div className="speakflow-shimmer h-3 w-5/6 rounded-full" />
          <div className="speakflow-shimmer h-3 w-4/5 rounded-full" />
          <div className="speakflow-shimmer h-3 w-3/4 rounded-full" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-soft-mauve/50 bg-ivory p-5 space-y-3"
          >
            <div className="speakflow-shimmer h-8 w-8 rounded-xl" />
            <div className="speakflow-shimmer h-4 w-2/3 rounded-full" />
            <div className="speakflow-shimmer h-3 w-full rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
};

export const ServiceNotice: React.FC<{
  title: string;
  message: string;
  envHint?: string;
}> = ({ title, message, envHint }) => (
  <div className="rounded-2xl border border-blush-pink/60 bg-midnight p-4 text-ivory shadow-card">
    <p className="text-sm font-bold text-blush-pink">{title}</p>
    <p className="mt-1 text-sm text-ivory/90">{message}</p>
    {envHint && (
      <p className="mt-2 inline-block rounded-lg bg-deep-night px-2.5 py-1 text-xs font-semibold text-ivory border border-soft-mauve">
        Env required: {envHint}
      </p>
    )}
  </div>
);

export const SpeakAloudButton: React.FC<{
  text: string;
  rate?: number;
  label?: string;
}> = ({ text, rate = 1, label = 'Listen' }) => {
  const handleSpeak = () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = rate;
    window.speechSynthesis.speak(utterance);
  };

  return (
    <Button type="button" variant="secondary" size="sm" onClick={handleSpeak}>
      <Volume2 className="h-3.5 w-3.5 text-blush-pink" />
      {label}
    </Button>
  );
};

export const CONFIDENCE_OPTIONS = [
  { value: 1, label: '1 • Guessing' },
  { value: 2, label: '2 • Unsure' },
  { value: 3, label: '3 • Okay' },
  { value: 4, label: '4 • Confident' },
  { value: 5, label: '5 • 100% Sure' },
] as const;

export const ConfidenceSelector: React.FC<{
  value?: number | null;
  onChange: (level: number) => void;
  showTamil?: boolean;
  questionLabel?: string;
}> = ({ value, onChange, showTamil = false, questionLabel = 'How confident are you with this answer?' }) => (
  <div className="mt-3 rounded-xl border border-soft-mauve/70 bg-royal-plum/10 p-3 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-bold text-royal-plum">{questionLabel}</p>
      {value ? (
        <span className="rounded-full bg-midnight px-2.5 py-0.5 text-[11px] font-bold text-blush-pink">
          {CONFIDENCE_OPTIONS.find((o) => o.value === value)?.label}
        </span>
      ) : (
        <span className="text-[11px] font-semibold text-soft-mauve">Select confidence level</span>
      )}
    </div>
    {showTamil && (
      <p className="text-[11px] font-semibold text-soft-mauve">
        இந்தப் பதிலில் உங்களுக்கு எவ்வளவு நம்பிக்கை உள்ளது?
      </p>
    )}
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
      {CONFIDENCE_OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <button
            type="button"
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
              selected
                ? 'border-blush-pink bg-blush-pink text-deep-night'
                : 'border-soft-mauve bg-ivory text-deep-night hover:bg-royal-plum hover:text-ivory'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);
