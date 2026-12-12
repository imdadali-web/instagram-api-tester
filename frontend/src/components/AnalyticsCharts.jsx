import { toLocalDateKey } from '../utils/calendarUtils.js';
import { Card, CardHeader } from './ui/Primitives.jsx';

function buildSevenDayBuckets(history = [], scheduledPosts = []) {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Span 4 past days + today + 2 upcoming days so both recent publish activity and upcoming schedules appear clearly
  for (let offset = -4; offset <= 2; offset += 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 12, 0, 0);
    days.push({
      key: toLocalDateKey(d),
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      subLabel: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      isToday: offset === 0,
      published: 0,
      scheduled: 0,
      failed: 0,
    });
  }

  const byKey = new Map(days.map((d) => [d.key, d]));

  for (const item of history) {
    const key = toLocalDateKey(item.createdAt);
    const bucket = byKey.get(key);
    if (!bucket) continue;
    if (item.status === 'success') bucket.published += 1;
    if (item.status === 'failed') bucket.failed += 1;
  }

  for (const post of scheduledPosts) {
    if (post.status === 'pending' || post.status === 'processing') {
      const key = toLocalDateKey(post.scheduledAt);
      const bucket = byKey.get(key);
      if (bucket) bucket.scheduled += 1;
    }
  }

  return days;
}

export default function AnalyticsCharts({ history = [], scheduledPosts = [], accounts = [] }) {
  const buckets = buildSevenDayBuckets(history, scheduledPosts);
  const maxTotal = Math.max(
    1,
    ...buckets.map((b) => b.published + b.scheduled + b.failed)
  );

  // Platform distribution across real history + scheduled + accounts
  const igPosts =
    history.filter((r) => r.platform === 'instagram').length +
    scheduledPosts.filter((p) => p.platform === 'instagram' && p.status !== 'cancelled').length;
  const fbPosts =
    history.filter((r) => r.platform === 'facebook_page').length +
    scheduledPosts.filter((p) => p.platform === 'facebook_page' && p.status !== 'cancelled').length;
  const totalPlatformPosts = igPosts + fbPosts;

  const successCount = history.filter((r) => r.status === 'success').length;
  const failedCount = history.filter((r) => r.status === 'failed').length;
  const totalAttempts = successCount + failedCount;
  const deliveryRate = totalAttempts > 0 ? Math.round((successCount / totalAttempts) * 100) : null;

  const igRatio = totalPlatformPosts > 0 ? igPosts / totalPlatformPosts : 0.5;
  const circumference = 2 * Math.PI * 36;
  const igStroke = circumference * igRatio;
  const fbStroke = circumference * (1 - igRatio);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-8">
        <CardHeader
          title="Publishing & Schedule Window"
          description="Real activity across the last 5 days and next 2 upcoming days"
          action={
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#16A34A]" /> Published
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#6366F1]" /> Scheduled
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#DC2626]" /> Failed
              </span>
            </div>
          }
        />

        <div className="mt-6">
          <div className="grid grid-cols-7 items-end gap-2 sm:gap-4 h-44 border-b border-[#E2E8F0] pb-2">
            {buckets.map((b) => {
              const pubH = Math.round((b.published / maxTotal) * 128);
              const schedH = Math.round((b.scheduled / maxTotal) * 128);
              const failH = Math.round((b.failed / maxTotal) * 128);
              const daySum = b.published + b.scheduled + b.failed;

              return (
                <div key={b.key} className="group flex flex-col items-center justify-end h-full">
                  <span className="mb-1 text-[10px] font-medium text-[#64748B] opacity-0 transition-opacity group-hover:opacity-100">
                    {daySum}
                  </span>
                  <div className="flex w-full max-w-[34px] flex-col-reverse overflow-hidden rounded-t-md bg-[#F1F5F9]/70 transition-all">
                    {b.published > 0 && (
                      <div
                        style={{ height: `${Math.max(6, pubH)}px` }}
                        className="w-full bg-[#16A34A] transition-all"
                        title={`${b.published} published`}
                      />
                    )}
                    {b.scheduled > 0 && (
                      <div
                        style={{ height: `${Math.max(6, schedH)}px` }}
                        className="w-full bg-[#6366F1] transition-all"
                        title={`${b.scheduled} scheduled`}
                      />
                    )}
                    {b.failed > 0 && (
                      <div
                        style={{ height: `${Math.max(6, failH)}px` }}
                        className="w-full bg-[#DC2626] transition-all"
                        title={`${b.failed} failed`}
                      />
                    )}
                    {daySum === 0 && <div className="h-1 w-full bg-[#E2E8F0]" />}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-2.5 grid grid-cols-7 gap-2 sm:gap-4 text-center">
            {buckets.map((b) => (
              <div key={b.key}>
                <p
                  className={`text-[11px] font-semibold ${
                    b.isToday ? 'text-[#6366F1]' : 'text-[#111827]'
                  }`}
                >
                  {b.isToday ? 'Today' : b.label}
                </p>
                <p className="text-[10px] text-[#64748B]">{b.subLabel}</p>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card className="lg:col-span-4 flex flex-col justify-between">
        <CardHeader
          title="Platform Breakdown"
          description="Live distribution & reliability"
        />

        <div className="my-5 flex items-center gap-5">
          <div className="relative h-24 w-24 shrink-0">
            <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r="36"
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="10"
              />
              {totalPlatformPosts > 0 ? (
                <>
                  <circle
                    cx="48"
                    cy="48"
                    r="36"
                    fill="none"
                    stroke="#8B5CF6"
                    strokeWidth="10"
                    strokeDasharray={`${igStroke} ${circumference}`}
                    strokeLinecap="butt"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r="36"
                    fill="none"
                    stroke="#6366F1"
                    strokeWidth="10"
                    strokeDasharray={`${fbStroke} ${circumference}`}
                    strokeDashoffset={-igStroke}
                    strokeLinecap="butt"
                  />
                </>
              ) : null}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-base font-semibold text-[#111827]">
                {deliveryRate !== null ? `${deliveryRate}%` : '—'}
              </span>
              <span className="text-[10px] text-[#64748B]">Success</span>
            </div>
          </div>

          <div className="flex-1 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#111827] font-medium">
                <span className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]" /> Instagram
              </span>
              <span className="font-semibold text-[#111827]">{igPosts}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[#111827] font-medium">
                <span className="h-2.5 w-2.5 rounded-full bg-[#6366F1]" /> Facebook Page
              </span>
              <span className="font-semibold text-[#111827]">{fbPosts}</span>
            </div>
            <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-2 text-[#64748B]">
              <span>Active Accounts</span>
              <span className="font-medium text-[#111827]">
                {accounts.filter((a) => a.status === 'active').length} / {accounts.length}
              </span>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[#64748B]">
          Computed from {totalAttempts} publishing attempt(s) and{' '}
          {scheduledPosts.filter((p) => p.status === 'pending').length} queued post(s).
        </p>
      </Card>
    </div>
  );
}
