import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAccounts, getHistory, getOverview, getScheduledPosts } from '../services/apiClient.js';
import AnalyticsCharts from '../components/AnalyticsCharts.jsx';
import { AccountStatusBadge, PlatformBadge } from '../components/PlatformBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';
import { IconAlert, IconCalendar, IconClock, IconCreate } from '../components/ui/Icons.jsx';
import { Badge, Card, CardHeader } from '../components/ui/Primitives.jsx';
import { formatLocalDateTime } from '../utils/calendarUtils.js';

export default function OverviewPage() {
  const [overview, setOverview] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [historyRecords, setHistoryRecords] = useState([]);
  const [scheduledPosts, setScheduledPosts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [ovRes, accRes, histRes, schedRes] = await Promise.all([
        getOverview(),
        getAccounts().catch(() => ({ data: { accounts: [] } })),
        getHistory({ limit: 100 }).catch(() => ({ data: { records: [] } })),
        getScheduledPosts().catch(() => ({ data: { scheduledPosts: [] } })),
      ]);
      setOverview(ovRes.data);
      setAccounts(accRes.data?.accounts || []);
      setHistoryRecords(histRes.data?.records || ovRes.data?.recentHistory || []);
      setScheduledPosts(schedRes.data?.scheduledPosts || []);
    } catch (err) {
      setError(err.message || 'Failed to load workspace overview.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (isLoading && !overview) {
    return <LoadingState variant="dashboard" message="Loading dashboard overview..." />;
  }

  const stats = overview?.accountStats || { total: 0, active: 0, attentionNeeded: 0, byPlatform: {} };
  const scheduledStats = overview?.scheduledStats || { pending: 0, processing: 0, failed: 0 };
  const recent = overview?.recentHistory || [];
  const upcomingScheduled = scheduledPosts
    .filter((p) => p.status === 'pending' || p.status === 'processing')
    .slice(0, 4);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
            Dashboard Overview
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Monitor connected channels, scheduled queue health, and live publishing telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/accounts"
            className="inline-flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-sm font-medium text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-[#F8FAFC]"
          >
            Connect Account
          </Link>
          <Link
            to="/calendar"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-sm font-medium text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-[#F8FAFC]"
          >
            <IconCalendar className="h-4 w-4 text-[#6366F1]" />
            Publishing Calendar
          </Link>
          <Link
            to="/create"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6366F1] px-4 text-sm font-medium text-white shadow-[0_1px_2px_rgba(99,102,241,0.22)] transition hover:bg-[#4F46E5]"
          >
            <IconCreate className="h-4 w-4" />
            Create Post
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onRetry={loadOverview} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="p-5">
          <p className="text-xs font-medium text-[#64748B]">Connected Channels</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#111827]">{stats.total}</p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {stats.byPlatform?.instagram || 0} IG · {stats.byPlatform?.facebook_page || 0} FB
          </p>
        </Card>

        <Card padding="p-5">
          <p className="text-xs font-medium text-[#64748B]">Active Connections</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#16A34A]">{stats.active}</p>
          <p className="mt-1.5 text-xs text-[#64748B]">Ready for immediate or scheduled delivery</p>
        </Card>

        <Card padding="p-5">
          <p className="text-xs font-medium text-[#64748B]">Scheduled Queue</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#6366F1]">
            {scheduledStats.pending}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {scheduledStats.processing > 0
              ? `${scheduledStats.processing} publishing now`
              : 'Pending future publish'}
          </p>
        </Card>

        <Card padding="p-5">
          <p className="text-xs font-medium text-[#64748B]">Needs Attention</p>
          <p
            className={`mt-2 text-2xl font-semibold tracking-tight ${
              stats.attentionNeeded + scheduledStats.failed > 0 ? 'text-[#DC2626]' : 'text-[#111827]'
            }`}
          >
            {stats.attentionNeeded + scheduledStats.failed}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {stats.attentionNeeded} expired account(s) · {scheduledStats.failed} failed job(s)
          </p>
        </Card>
      </div>

      {stats.attentionNeeded > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">
          <div className="flex items-center gap-2.5">
            <IconAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
            <span>
              {stats.attentionNeeded} connected account(s) need token verification or reconnection.
            </span>
          </div>
          <Link to="/accounts" className="text-xs font-semibold text-[#B45309] hover:underline">
            Review Accounts →
          </Link>
        </div>
      )}

      <AnalyticsCharts
        history={historyRecords.length ? historyRecords : recent}
        scheduledPosts={scheduledPosts}
        accounts={accounts}
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Account Channels"
            description="Authorized accounts in workspace"
            action={
              <Link to="/accounts" className="text-xs font-medium text-[#6366F1] hover:underline">
                Manage →
              </Link>
            }
          />

          <div className="mt-4 space-y-2.5">
            {accounts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#CBD5E1] p-4 text-center text-xs text-[#64748B]">
                No channels connected yet.
              </p>
            ) : (
              accounts.slice(0, 4).map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <PlatformBadge platform={acc.platform} />
                      <span className="truncate text-sm font-medium text-[#111827]">
                        {acc.displayName}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#64748B]">
                      {acc.username ? `@${acc.username}` : `ID ${acc.externalAccountId}`}
                    </p>
                  </div>
                  <AccountStatusBadge status={acc.status} isMock={acc.isMock} />
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            title="Upcoming Scheduled Queue"
            description="Next queued posts in local time"
            action={
              <Link to="/calendar" className="text-xs font-medium text-[#6366F1] hover:underline">
                Open Calendar →
              </Link>
            }
          />

          <div className="mt-4">
            {upcomingScheduled.length === 0 ? (
              <EmptyState
                title="No upcoming scheduled posts"
                description="Schedule an Instagram or Facebook post in advance from the composer."
                action={
                  <Link
                    to="/create?timing=schedule"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#6366F1] px-3 text-xs font-medium text-white hover:bg-[#4F46E5]"
                  >
                    Schedule a Post
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {upcomingScheduled.map((post) => (
                  <div key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <PlatformBadge platform={post.platform} />
                        <span className="text-xs font-medium text-[#111827]">{post.accountLabel}</span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#64748B]">
                        {post.caption || `[${post.postType}]`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <IconClock className="h-3.5 w-3.5 text-[#6366F1]" />
                      <span className="font-medium text-[#111827]">
                        {formatLocalDateTime(post.scheduledAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Recent Publishing Activity"
          description="Latest completed attempts across platforms"
          action={
            <Link to="/history" className="text-xs font-medium text-[#6366F1] hover:underline">
              View all history →
            </Link>
          }
        />

        <div className="mt-4">
          {recent.length === 0 ? (
            <EmptyState
              title="No posts published yet"
              description="Connect an Instagram Professional account or Facebook Page and publish your first post."
              action={
                <Link
                  to="/create"
                  className="inline-flex h-8 items-center rounded-lg bg-[#6366F1] px-3.5 text-xs font-medium text-white hover:bg-[#4F46E5]"
                >
                  Go to Create Post
                </Link>
              }
            />
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {recent.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PlatformBadge platform={item.platform} />
                      <span className="font-medium text-[#111827]">{item.accountLabel}</span>
                      {item.isMock && <Badge variant="warning">Mock</Badge>}
                    </div>
                    <p className="truncate text-xs text-[#64748B]">
                      {item.caption || `[${item.postType}]`}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <Badge variant={item.status === 'success' ? 'success' : 'error'} dot>
                      {item.status === 'success' ? 'Published' : 'Failed'}
                    </Badge>
                    <time className="text-xs text-[#64748B]">
                      {new Date(item.createdAt).toLocaleString()}
                    </time>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
