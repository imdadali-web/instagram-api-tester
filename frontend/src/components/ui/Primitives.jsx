import { useEffect, useState } from 'react';
import { IconClose } from './Icons.jsx';

const BUTTON_VARIANTS = {
  primary:
    'bg-[#6366F1] text-white border border-[#6366F1] shadow-[0_1px_2px_rgba(99,102,241,0.22)] hover:bg-[#4F46E5] hover:border-[#4F46E5] disabled:bg-[#CBD5E1] disabled:border-[#CBD5E1] disabled:shadow-none',
  secondary:
    'bg-white text-[#111827] border border-[#E2E8F0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] disabled:opacity-50',
  subtle:
    'bg-[#EEF2FF] text-[#4F46E5] border border-[#E0E7FF] hover:bg-[#E0E7FF]/70 disabled:opacity-50',
  danger:
    'bg-[#DC2626] text-white border border-[#DC2626] shadow-[0_1px_2px_rgba(220,38,38,0.2)] hover:bg-[#B91C1C] disabled:opacity-50',
  dangerOutline:
    'bg-white text-[#DC2626] border border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-50',
  warning:
    'bg-[#D97706] text-white border border-[#D97706] hover:bg-[#B45309] disabled:opacity-50',
  ghost:
    'bg-transparent text-[#64748B] border border-transparent hover:bg-[#F1F5F9] hover:text-[#111827] disabled:opacity-50',
};

const BUTTON_SIZES = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-sm rounded-lg gap-2',
  lg: 'h-10 px-4.5 text-sm rounded-lg gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/30 disabled:cursor-not-allowed ${
        BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary
      } ${BUTTON_SIZES[size] || BUTTON_SIZES.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ className = '', padding = 'p-6', children }) {
  return (
    <section
      className={`rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${padding} ${className}`}
    >
      {children}
    </section>
  );
}

export function CardHeader({ title, description, action = null, className = '' }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div>
        <h2 className="text-base font-semibold tracking-[-0.01em] text-[#111827]">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-[#64748B]">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

const BADGE_VARIANTS = {
  neutral: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
  indigo: 'bg-[#EEF2FF] text-[#4F46E5] border-[#C7D2FE]',
  violet: 'bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]',
  success: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  error: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
};

export function Badge({ variant = 'neutral', dot = false, className = '', children }) {
  const dotColor =
    variant === 'success'
      ? 'bg-[#16A34A]'
      : variant === 'warning'
      ? 'bg-[#D97706]'
      : variant === 'error'
      ? 'bg-[#DC2626]'
      : variant === 'indigo'
      ? 'bg-[#6366F1]'
      : variant === 'violet'
      ? 'bg-[#8B5CF6]'
      : 'bg-[#64748B]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral
      } ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Tabs({ options = [], value, onChange, disabled = false, className = '' }) {
  return (
    <div
      role="tablist"
      className={`inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={disabled || opt.disabled}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
              isActive
                ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-[#E2E8F0]/80'
                : 'text-[#64748B] hover:text-[#111827]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Tooltip({ content, position = 'top', children }) {
  const [visible, setVisible] = useState(false);
  if (!content) return children;

  const posClasses =
    position === 'right'
      ? 'left-full top-1/2 ml-2.5 -translate-y-1/2'
      : 'bottom-full left-1/2 mb-2 -translate-x-1/2';

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-[#111827] px-2.5 py-1 text-[11px] font-medium text-white shadow-md ${posClasses}`}
        >
          {content}
        </span>
      )}
    </span>
  );
}

export function Modal({ isOpen = true, onClose, title, subtitle = null, maxWidth = 'max-w-2xl', children }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        onClose?.();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`max-h-[90vh] w-full ${maxWidth} overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_16px_40px_rgba(15,23,42,0.12)]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#111827]">{title}</h2>
            {subtitle && <div className="mt-1 text-xs text-[#64748B]">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#111827]"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

export function FieldLabel({ htmlFor, required = false, optional = false, children, className = '' }) {
  return (
    <label htmlFor={htmlFor} className={`block text-xs font-medium text-[#334155] ${className}`}>
      {children}
      {required && <span className="ml-0.5 text-[#DC2626]">*</span>}
      {optional && <span className="ml-1 font-normal text-[#64748B]">(optional)</span>}
    </label>
  );
}

const INPUT_BASE =
  'w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#94A3B8] transition-colors focus:border-[#6366F1] focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15 disabled:bg-[#F8FAFC] disabled:text-[#64748B]';

export function Input({ className = '', ...props }) {
  return <input className={`${INPUT_BASE} ${className}`} {...props} />;
}

export function Select({ className = '', children, ...props }) {
  return (
    <select
      className={`rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#111827] transition-colors focus:border-[#6366F1] focus:outline-none focus:ring-2 focus:ring-[#6366F1]/15 disabled:bg-[#F8FAFC] disabled:text-[#64748B] ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({ className = '', ...props }) {
  return <textarea className={`${INPUT_BASE} ${className}`} {...props} />;
}
