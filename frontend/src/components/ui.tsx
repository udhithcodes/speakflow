import React from 'react';
import { Loader2, MessageSquareText, Volume2 } from 'lucide-react';

export const SpeakFlowLogo: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="inline-flex items-center gap-2.5 select-none">
    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-cream shadow-card">
      <MessageSquareText className="h-5 w-5" />
    </div>
    {!compact && (
      <div className="leading-tight">
        <span className="block text-lg font-bold tracking-tight text-primary">SpeakFlow</span>
        <span className="block text-xs font-medium text-secondary">
          60 Days to Confident English
        </span>
      </div>
    )}
  </div>
);

interface CardProps {
  children: React.ReactNode;
  className?: string;
  tone?: 'warm' | 'cream' | 'teal' | 'primary';
}

export const Card: React.FC<CardProps> = ({ children, className = '', tone = 'warm' }) => {
  const toneClass = {
    warm: 'bg-warm-neutral/70 border-muted-sage text-primary',
    cream: 'bg-cream border-muted-sage text-primary',
    teal: 'bg-soft-teal/35 border-muted-sage text-primary',
    primary: 'bg-primary border-primary text-cream',
  }[tone];

  return (
    <div className={`rounded-3xl border p-6 shadow-card transition-all ${toneClass} ${className}`}>
      {children}
    </div>
  );
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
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
    primary: 'bg-primary text-cream hover:bg-primary/90 border border-primary shadow-card',
    secondary: 'bg-secondary text-cream hover:bg-secondary/90 border border-secondary',
    outline: 'bg-cream text-primary border border-muted-sage hover:bg-warm-neutral',
    ghost: 'bg-transparent text-primary hover:bg-warm-neutral/70 border border-transparent',
  }[variant];

  const sizeClasses = {
    sm: 'px-3.5 py-2 text-xs rounded-xl',
    md: 'px-5 py-2.5 text-sm rounded-2xl',
    lg: 'px-6 py-3.5 text-base rounded-2xl',
  }[size];

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'primary' | 'soft' | 'warm';
  className?: string;
}> = ({ children, tone = 'soft', className = '' }) => {
  const toneClasses = {
    primary: 'bg-primary text-cream',
    soft: 'bg-soft-teal/45 text-primary border border-muted-sage',
    warm: 'bg-warm-neutral text-primary border border-muted-sage',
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
}> = ({ value, label, showPercent = true }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-1.5">
      {(label || showPercent) && (
        <div className="flex items-center justify-between text-xs font-semibold text-primary">
          <span>{label}</span>
          {showPercent && <span className="text-secondary">{clamped}%</span>}
        </div>
      )}
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted-sage/60">
        <div
          className="h-full rounded-full bg-primary transition-all duration-500"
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
  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-primary sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm font-medium text-secondary sm:text-base">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading SpeakFlow...' }) => (
  <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-primary">
    <Loader2 className="h-8 w-8 animate-spin text-primary" />
    <p className="text-sm font-semibold text-secondary">{label}</p>
  </div>
);

export const ServiceNotice: React.FC<{
  title: string;
  message: string;
  envHint?: string;
}> = ({ title, message, envHint }) => (
  <div className="rounded-2xl border border-muted-sage bg-soft-teal/30 p-4 text-primary">
    <p className="text-sm font-bold">{title}</p>
    <p className="mt-1 text-sm text-primary/90">{message}</p>
    {envHint && (
      <p className="mt-2 inline-block rounded-lg bg-cream px-2.5 py-1 text-xs font-semibold text-primary border border-muted-sage">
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
    <Button type="button" variant="outline" size="sm" onClick={handleSpeak}>
      <Volume2 className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
};
