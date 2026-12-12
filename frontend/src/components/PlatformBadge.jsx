export function PlatformIcon({ platform, className = 'h-4 w-4' }) {
  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.5v3h2.7V21h3.3z" />
    </svg>
  );
}

export function PlatformBadge({ platform }) {
  const isIg = platform === 'instagram';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        isIg ? 'bg-pink-50 text-pink-700 ring-1 ring-pink-200' : 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
      }`}
    >
      <PlatformIcon platform={platform} className="h-3.5 w-3.5" />
      {isIg ? 'Instagram' : 'Facebook Page'}
    </span>
  );
}

export function AccountStatusBadge({ status, isMock = false }) {
  const styles = {
    active: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    expired: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
    error: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
    disconnected: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
  };

  const labels = {
    active: 'Active',
    expired: 'Expired',
    error: 'Error',
    disconnected: 'Disconnected',
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
          styles[status] || styles.disconnected
        }`}
      >
        {labels[status] || status}
      </span>
      {isMock && (
        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          Mock
        </span>
      )}
    </span>
  );
}
