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
            ? 'bg-forest border-gold/60 text-sand'
            : 'bg-dark-pine border-forest text-sand'
        }`}
      >
        <MessageSquareText className="h-5 w-5 text-gold" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <span
            className={`block text-lg font-bold tracking-tight ${
              isDarkSurface ? 'text-sand' : 'text-forest'
            }`}
          >
            SpeakFlow
          </span>
          <span
            className={`block text-xs font-medium ${
              isDarkSurface ? 'text-sage' : 'text-obsidian/75'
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
  tone?: 'sand' | 'dark' | 'obsidian' | 'forest';
}

export const Card: React.FC<CardProps> = ({ children, className = '', tone = 'sand' }) => {
  const toneClass = {
    sand: 'bg-sand border-sage text-obsidian',
    dark: 'bg-dark-pine border-forest text-sand',
    obsidian: 'bg-obsidian border-forest text-sand',
    forest: 'bg-forest border-gold/40 text-sand',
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
      'bg-gold text-obsidian border border-gold hover:bg-forest hover:text-sand hover:border-forest active:bg-dark-pine active:text-sand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest shadow-card',
    secondary:
      'bg-dark-pine text-sand border border-forest hover:bg-forest hover:text-sand active:bg-obsidian focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold',
    outline:
      'bg-sand text-obsidian border border-sage hover:bg-dark-pine hover:text-sand hover:border-dark-pine focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest',
    outlineDark:
      'bg-transparent text-sand border border-sage/70 hover:bg-forest hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold',
    ghost:
      'bg-transparent text-forest hover:bg-forest/15 border border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest',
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
  tone?: 'gold' | 'forest' | 'sage' | 'dark' | 'sand';
  className?: string;
}> = ({ children, tone = 'forest', className = '' }) => {
  const toneClasses = {
    gold: 'bg-gold text-obsidian border border-gold',
    forest: 'bg-forest text-sand border border-forest',
    sage: 'bg-sage/30 text-obsidian border border-sage',
    dark: 'bg-dark-pine text-sand border border-forest',
    sand: 'bg-sand text-forest border border-sage',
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
  tone?: 'sage' | 'gold' | 'forest';
  surface?: 'light' | 'dark';
}> = ({ value, label, showPercent = true, tone = 'sage', surface = 'light' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const fillClass = {
    sage: 'bg-sage',
    gold: 'bg-gold',
    forest: 'bg-forest',
  }[tone];
  const trackClass = surface === 'dark' ? 'bg-obsidian/70' : 'bg-dark-pine/15';
  const labelColor = surface === 'dark' ? 'text-sand' : 'text-obsidian';
  const pctColor = surface === 'dark' ? 'text-gold' : 'text-forest';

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
  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-sage/60 pb-5">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-forest sm:text-3xl">{title}</h1>
      {subtitle && (
        <p className="mt-1 text-sm font-medium text-obsidian/80 sm:text-base">{subtitle}</p>
      )}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({
  label = 'Loading SpeakFlow...',
}) => (
  <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-forest">
    <Loader2 className="h-8 w-8 animate-spin text-gold" />
    <p className="text-sm font-semibold text-obsidian/80">{label}</p>
  </div>
);

export const ServiceNotice: React.FC<{
  title: string;
  message: string;
  envHint?: string;
}> = ({ title, message, envHint }) => (
  <div className="rounded-2xl border border-gold/60 bg-dark-pine p-4 text-sand shadow-card">
    <p className="text-sm font-bold text-gold">{title}</p>
    <p className="mt-1 text-sm text-sand/90">{message}</p>
    {envHint && (
      <p className="mt-2 inline-block rounded-lg bg-obsidian px-2.5 py-1 text-xs font-semibold text-sage border border-forest">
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
      <Volume2 className="h-3.5 w-3.5 text-gold" />
      {label}
    </Button>
  );
};
