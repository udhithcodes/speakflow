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
            ? 'bg-steel-blue border-sky-blue/50 text-ice-white'
            : 'bg-espresso border-mocha text-ice-white'
        }`}
      >
        <MessageSquareText className="h-5 w-5 text-sky-blue" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <span
            className={`block text-lg font-bold tracking-tight ${
              isDarkSurface ? 'text-ice-white' : 'text-espresso'
            }`}
          >
            SpeakFlow
          </span>
          <span
            className={`block text-xs font-medium ${
              isDarkSurface ? 'text-sky-blue' : 'text-steel-blue'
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
  tone?: 'ice' | 'sky' | 'espresso' | 'steel';
}

export const Card: React.FC<CardProps> = ({ children, className = '', tone = 'ice' }) => {
  const toneClass = {
    ice: 'bg-ice-white border-mocha/45 text-espresso',
    sky: 'bg-sky-blue/25 border-sky-blue text-espresso',
    espresso: 'bg-espresso border-mocha/60 text-ice-white',
    steel: 'bg-steel-blue border-sky-blue/50 text-ice-white',
  }[tone];

  return (
    <div className={`rounded-2xl border p-6 shadow-card transition-all ${toneClass} ${className}`}>
      {children}
    </div>
  );
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'highlight' | 'outline' | 'outlineDark' | 'ghost';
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
      'bg-steel-blue text-ice-white border border-steel-blue hover:bg-espresso hover:text-ice-white hover:border-espresso active:bg-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue shadow-card',
    secondary:
      'bg-ice-white text-espresso border border-mocha hover:bg-sky-blue/35 hover:border-steel-blue hover:text-espresso active:bg-sky-blue/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue',
    highlight:
      'bg-sky-blue text-espresso border border-sky-blue hover:bg-steel-blue hover:text-ice-white hover:border-steel-blue active:bg-espresso active:text-ice-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue shadow-card',
    outline:
      'bg-ice-white text-espresso border border-mocha hover:bg-sky-blue/30 hover:border-steel-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue',
    outlineDark:
      'bg-transparent text-ice-white border border-mocha hover:bg-steel-blue hover:border-sky-blue hover:text-ice-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-blue',
    ghost:
      'bg-transparent text-steel-blue hover:bg-sky-blue/25 hover:text-espresso border border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue',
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
  tone?: 'sky' | 'steel' | 'espresso' | 'mocha' | 'ice';
  className?: string;
}> = ({ children, tone = 'sky', className = '' }) => {
  const toneClasses = {
    sky: 'bg-sky-blue text-espresso border border-sky-blue',
    steel: 'bg-steel-blue text-ice-white border border-steel-blue',
    espresso: 'bg-espresso text-ice-white border border-mocha/60',
    mocha: 'bg-mocha text-ice-white border border-mocha',
    ice: 'bg-ice-white text-espresso border border-mocha/60',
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
  tone?: 'steel' | 'sky' | 'espresso' | 'mocha';
  surface?: 'light' | 'dark';
}> = ({ value, label, showPercent = true, tone = 'steel', surface = 'light' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const fillClass = {
    steel: 'bg-steel-blue',
    sky: 'bg-sky-blue',
    espresso: 'bg-espresso',
    mocha: 'bg-mocha',
  }[tone];
  const trackClass = surface === 'dark' ? 'bg-ice-white/20' : 'bg-mocha/20';
  const labelColor = surface === 'dark' ? 'text-ice-white' : 'text-espresso';
  const pctColor = surface === 'dark' ? 'text-sky-blue' : 'text-steel-blue';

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
  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-mocha/35 pb-5">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-espresso sm:text-3xl">{title}</h1>
      {subtitle && (
        <p className="mt-1 text-sm font-medium text-steel-blue sm:text-base">{subtitle}</p>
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
      <div className="rounded-2xl border border-mocha/50 bg-ice-white p-5 text-espresso shadow-card space-y-3 animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="flex h-9 items-end gap-1 rounded-xl bg-espresso px-2.5 py-2 border border-steel-blue">
            {waveHeights.map((h, i) => (
              <span
                key={i}
                className={`speakflow-wave-bar w-1 rounded-full bg-sky-blue ${h}`}
                style={{ animationDelay: `${i * 110}ms` }}
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-espresso truncate">{label}</p>
            <p className="text-[11px] font-semibold text-steel-blue">
              SpeakFlow • 60 Days to Confident English
            </p>
          </div>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-mocha/20 border border-mocha/30">
          <div className="speakflow-glide-bar h-full w-2/5 rounded-full bg-steel-blue" />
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
      {/* Clean Editorial Voice-Wave Loader Header */}
      <div className="rounded-2xl border border-mocha/50 bg-espresso p-6 text-ice-white shadow-soft space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 items-end gap-1 rounded-xl bg-steel-blue px-3 py-2.5 border border-sky-blue/60">
              {waveHeights.map((h, i) => (
                <span
                  key={i}
                  className={`speakflow-wave-bar w-1.5 rounded-full bg-sky-blue ${h}`}
                  style={{ animationDelay: `${i * 120}ms` }}
                />
              ))}
            </div>
            <div>
              <p className="text-base font-extrabold text-ice-white">{label}</p>
              <p className="text-xs font-semibold text-sky-blue">
                Syncing your lessons &amp; progress...
              </p>
            </div>
          </div>
          <span className="rounded-full border border-sky-blue/50 bg-steel-blue px-3 py-1 text-[11px] font-bold text-ice-white">
            SpeakFlow
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-ice-white/15 border border-mocha/40">
          <div className="speakflow-glide-bar h-full w-1/3 rounded-full bg-sky-blue" />
        </div>
      </div>

      {/* Calibrated Skeleton Layout Preview */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-mocha/45 bg-ice-white p-6 space-y-4">
          <div className="speakflow-shimmer h-4 w-32 rounded-full" />
          <div className="speakflow-shimmer h-7 w-3/4 rounded-xl" />
          <div className="speakflow-shimmer h-4 w-1/2 rounded-full" />
          <div className="pt-2 flex gap-3">
            <div className="speakflow-shimmer h-10 w-36 rounded-xl" />
            <div className="speakflow-shimmer h-10 w-32 rounded-xl" />
          </div>
        </div>
        <div className="lg:col-span-5 rounded-2xl border border-mocha/45 bg-ice-white p-6 space-y-3">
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
            className="rounded-2xl border border-mocha/45 bg-ice-white p-5 space-y-3"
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
  <div className="rounded-2xl border border-steel-blue bg-sky-blue/25 p-4 text-espresso shadow-card">
    <p className="text-sm font-bold text-espresso">{title}</p>
    <p className="mt-1 text-sm font-medium text-steel-blue">{message}</p>
    {envHint && (
      <p className="mt-2 inline-block rounded-lg bg-ice-white px-2.5 py-1 text-xs font-semibold text-espresso border border-mocha">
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
      <Volume2 className="h-3.5 w-3.5 text-steel-blue" />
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
}> = ({ value, onChange, questionLabel = 'How confident are you with this answer?' }) => (
  <div className="mt-3 rounded-xl border border-mocha/50 bg-sky-blue/15 p-3 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-bold text-espresso">{questionLabel}</p>
      {value ? (
        <span className="rounded-full bg-espresso px-2.5 py-0.5 text-[11px] font-bold text-sky-blue">
          {CONFIDENCE_OPTIONS.find((o) => o.value === value)?.label}
        </span>
      ) : (
        <span className="text-[11px] font-semibold text-steel-blue">Select confidence level</span>
      )}
    </div>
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
                ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                : 'border-mocha/60 bg-ice-white text-espresso hover:bg-sky-blue/35 hover:border-steel-blue'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);
