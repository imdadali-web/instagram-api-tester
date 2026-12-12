import { Badge } from './ui/Primitives.jsx';

export function PlatformIcon({ platform, className = 'h-3.5 w-3.5' }) {
  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5.5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        isIg
          ? 'border-[#DDD6FE] bg-[#F5F3FF] text-[#7C3AED]'
          : 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]'
      }`}
    >
      <PlatformIcon platform={platform} className="h-3.5 w-3.5" />
      {isIg ? 'Instagram' : 'Facebook Page'}
    </span>
  );
}

export function AccountStatusBadge({ status, isMock = false }) {
  const variant =
    status === 'active'
      ? 'success'
      : status === 'expired'
      ? 'warning'
      : status === 'error'
      ? 'error'
      : 'neutral';

  const labels = {
    active: 'Active',
    expired: 'Expired',
    error: 'Error',
    disconnected: 'Disconnected',
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge variant={variant} dot>
        {labels[status] || status}
      </Badge>
      {isMock && <Badge variant="warning">Mock</Badge>}
    </span>
  );
}
