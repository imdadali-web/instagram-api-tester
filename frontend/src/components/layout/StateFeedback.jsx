import { IconAlert, IconCalendar } from '../ui/Icons.jsx';
import { Button } from '../ui/Primitives.jsx';

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-lg bg-[#E2E8F0]/75 ${className}`} aria-hidden="true" />;
}

export function LoadingState({ message = 'Loading...', variant = 'cards' }) {
  if (variant === 'table') {
    return (
      <div
        aria-label={message}
        className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
          <Skeleton className="h-3.5 w-48" />
        </div>
        <div className="divide-y divide-[#E2E8F0] p-5 space-y-4">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 pt-3 first:pt-0">
              <div className="flex items-center gap-3">
                <Skeleton className="h-8 w-24 rounded-full" />
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-64" />
                </div>
              </div>
              <Skeleton className="h-7 w-16" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'calendar') {
    return (
      <div
        aria-label={message}
        className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="grid grid-cols-7 gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] p-3">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Skeleton key={i} className="mx-auto h-3.5 w-10" />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-[#E2E8F0]">
          {Array.from({ length: 14 }).map((_, idx) => (
            <div key={idx} className="min-h-[100px] bg-white p-2.5 space-y-2">
              <Skeleton className="h-5 w-5 rounded-full" />
              {idx % 3 === 0 && <Skeleton className="h-7 w-full rounded-md" />}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'dashboard') {
    return (
      <div aria-label={message} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-7 w-14" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-44 w-full" />
          </div>
          <div className="lg:col-span-4 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-44 w-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label={message}
      className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4"
    >
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9 rounded-xl" />
        <div className="space-y-1.5 flex-1">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}

export function EmptyState({ title, description, action = null, icon = null }) {
  return (
    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-10 text-center">
      <div className="mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#6366F1]">
        {icon || <IconCalendar className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold text-[#111827]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-[#64748B]">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorAlert({ message, onRetry = null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <IconAlert className="h-4 w-4 shrink-0 text-[#DC2626]" />
        <span className="break-words">{message}</span>
      </div>
      {onRetry && (
        <Button variant="dangerOutline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
