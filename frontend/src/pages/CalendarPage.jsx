import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  cancelScheduledPost,
  getAccounts,
  getScheduledPostDetail,
  getScheduledPosts,
  retryScheduledPost,
  updateScheduledPost,
} from '../services/apiClient.js';
import { PlatformBadge, PlatformIcon } from '../components/PlatformBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconCreate,
  IconRefresh,
} from '../components/ui/Icons.jsx';
import {
  Badge,
  Button,
  Card,
  FieldLabel,
  Input,
  Modal,
  Select,
  Tabs,
  Textarea,
} from '../components/ui/Primitives.jsx';
import { useToast } from '../components/ui/ToastProvider.jsx';
import {
  formatLocalDateTime,
  getLocalTimeZoneName,
  getViewDateRange,
  groupScheduledPostsByLocalDay,
  localDateTimeToUtcIso,
  shiftCalendarAnchor,
  toLocalDateKey,
  utcIsoToLocalDateAndTime,
} from '../utils/calendarUtils.js';

const STATUS_VARIANTS = {
  pending: 'indigo',
  processing: 'violet',
  published: 'success',
  failed: 'error',
  cancelled: 'neutral',
};

const EVENT_CARD_STYLES = {
  pending: 'border-[#C7D2FE] bg-[#EEF2FF]/70 text-[#312E81] hover:border-[#6366F1]',
  processing: 'border-[#DDD6FE] bg-[#F5F3FF] text-[#5B21B6] hover:border-[#8B5CF6]',
  published: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D] hover:border-[#16A34A]',
  failed: 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:border-[#DC2626]',
  cancelled: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] hover:border-[#CBD5E1]',
};

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function StatusBadge({ status }) {
  return (
    <Badge variant={STATUS_VARIANTS[status] || 'neutral'} dot className="capitalize">
      {status}
    </Badge>
  );
}

function formatLocalTimeOnly(utcIso) {
  const ts = Date.parse(utcIso);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function CalendarPage() {
  const { addToast } = useToast();
  const [viewMode, setViewMode] = useState('month');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [platformFilter, setPlatformFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [accounts, setAccounts] = useState([]);
  const [posts, setPosts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [detailError, setDetailError] = useState(null);

  const range = useMemo(() => getViewDateRange(anchorDate, viewMode), [anchorDate, viewMode]);
  const localTimeZone = useMemo(() => getLocalTimeZoneName(), []);
  const todayKey = toLocalDateKey(new Date());

  const loadCalendarData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [accRes, schedRes] = await Promise.all([
        getAccounts(),
        getScheduledPosts({
          start: range.startUtcIso,
          end: range.endUtcIso,
          platform: platformFilter || undefined,
          accountId: accountFilter || undefined,
          status: statusFilter || undefined,
        }),
      ]);
      setAccounts(accRes.data?.accounts || []);
      setPosts(schedRes.data?.scheduledPosts || []);
    } catch (err) {
      setError(err.message || 'Failed to load publishing calendar.');
    } finally {
      setIsLoading(false);
    }
  }, [range.startUtcIso, range.endUtcIso, platformFilter, accountFilter, statusFilter]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  const postsByDay = useMemo(() => groupScheduledPostsByLocalDay(posts), [posts]);

  async function openDetail(id) {
    setIsLoadingDetail(true);
    setDetailError(null);
    setIsEditing(false);
    setConfirmingCancel(false);
    try {
      const res = await getScheduledPostDetail(id);
      const sp = res.data?.scheduledPost;
      setSelectedDetail(res.data);
      if (sp) {
        const localParts = utcIsoToLocalDateAndTime(sp.scheduledAt);
        setEditDate(localParts.date);
        setEditTime(localParts.time);
        setEditCaption(sp.caption || '');
      }
    } catch (err) {
      setError(err.message || 'Failed to load scheduled post details.');
    } finally {
      setIsLoadingDetail(false);
    }
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    const post = selectedDetail?.scheduledPost;
    if (!post || isMutating) return;

    const nextUtc = localDateTimeToUtcIso(editDate, editTime);
    if (!nextUtc) {
      setDetailError('Select a valid local date and time.');
      return;
    }
    if (Date.parse(nextUtc) <= Date.now()) {
      setDetailError('Rescheduled date and time must be in the future.');
      return;
    }

    setIsMutating(true);
    setDetailError(null);
    try {
      await updateScheduledPost(post.id, {
        scheduledAt: nextUtc,
        caption: editCaption,
      });
      setIsEditing(false);
      addToast({ title: 'Scheduled post updated' });
      await loadCalendarData();
      await openDetail(post.id);
    } catch (err) {
      setDetailError(err.message || 'Failed to update scheduled post.');
    } finally {
      setIsMutating(false);
    }
  }

  async function handleCancelPost(id) {
    if (isMutating) return;
    setIsMutating(true);
    setDetailError(null);
    try {
      await cancelScheduledPost(id);
      setConfirmingCancel(false);
      addToast({ title: 'Scheduled post cancelled', variant: 'warning' });
      await loadCalendarData();
      await openDetail(id);
    } catch (err) {
      setDetailError(err.message || 'Failed to cancel scheduled post.');
    } finally {
      setIsMutating(false);
    }
  }

  async function handleRetryPost(id) {
    if (isMutating) return;
    setIsMutating(true);
    setDetailError(null);
    try {
      await retryScheduledPost(id);
      addToast({ title: 'Failed post queued for retry' });
      await loadCalendarData();
      await openDetail(id);
    } catch (err) {
      setDetailError(err.message || 'Failed to queue retry.');
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
            Publishing Calendar
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Plan and inspect scheduled Facebook & Instagram posts in{' '}
            <span className="font-medium text-[#111827]">{localTimeZone}</span> (stored canonically in UTC).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" disabled={isLoading} onClick={loadCalendarData}>
            <IconRefresh className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Link
            to="/create?timing=schedule"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6366F1] px-4 text-sm font-medium text-white shadow-[0_1px_2px_rgba(99,102,241,0.22)] transition hover:bg-[#4F46E5]"
          >
            <IconCreate className="h-4 w-4" />
            Schedule Post
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onRetry={loadCalendarData} />

      <Card padding="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white p-0.5">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => setAnchorDate((d) => shiftCalendarAnchor(d, viewMode, -1))}
                className="rounded-md p-1.5 text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#111827]"
              >
                <IconChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(new Date())}
                className="rounded-md px-2.5 py-1 text-xs font-medium text-[#111827] transition hover:bg-[#F8FAFC]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => setAnchorDate((d) => shiftCalendarAnchor(d, viewMode, 1))}
                className="rounded-md p-1.5 text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#111827]"
              >
                <IconChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="ml-1 text-base font-semibold text-[#111827]">{range.title}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'month', label: 'Month' },
                { value: 'week', label: 'Week' },
                { value: 'day', label: 'Day' },
              ]}
            />

            <Select
              aria-label="Filter by platform"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="h-8 py-1 text-xs"
            >
              <option value="">All Platforms</option>
              <option value="instagram">Instagram</option>
              <option value="facebook_page">Facebook Page</option>
            </Select>

            <Select
              aria-label="Filter by account"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="h-8 py-1 text-xs max-w-[180px]"
            >
              <option value="">All Accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.displayName} {acc.username ? `(@${acc.username})` : ''}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 py-1 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="published">Published</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <LoadingState variant="calendar" message="Loading scheduled posts..." />
      ) : (
        <>
          {viewMode === 'month' && (
            <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="grid grid-cols-7 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                {WEEKDAY_HEADERS.map((day) => (
                  <div key={day} className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-[#E2E8F0]">
                {range.days.map((day) => {
                  const key = toLocalDateKey(day);
                  const dayPosts = postsByDay.get(key) || [];
                  const isCurrentMonth = day.getMonth() === range.activeMonth;
                  const isToday = key === todayKey;

                  return (
                    <div
                      key={key}
                      className={`min-h-[118px] p-2 transition-colors ${
                        isCurrentMonth ? 'bg-white' : 'bg-[#F8FAFC]/80 text-[#94A3B8]'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday
                              ? 'bg-[#6366F1] text-white'
                              : isCurrentMonth
                              ? 'text-[#111827]'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {day.getDate()}
                        </span>
                        {dayPosts.length > 0 && (
                          <span className="rounded-full bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                            {dayPosts.length}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        {dayPosts.map((post) => {
                          const isIg = post.platform === 'instagram';
                          return (
                            <button
                              key={post.id}
                              type="button"
                              onClick={() => openDetail(post.id)}
                              className={`w-full rounded-lg border px-2 py-1 text-left text-[11px] transition-all ${
                                EVENT_CARD_STYLES[post.status] || EVENT_CARD_STYLES.pending
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-semibold">
                                <span className="truncate">{formatLocalTimeOnly(post.scheduledAt)}</span>
                                <span
                                  className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-[9px] font-semibold ${
                                    isIg
                                      ? 'bg-[#F5F3FF] text-[#7C3AED]'
                                      : 'bg-[#EEF2FF] text-[#4338CA]'
                                  }`}
                                >
                                  <PlatformIcon platform={post.platform} className="h-2.5 w-2.5" />
                                  {isIg ? 'IG' : 'FB'}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate font-normal">
                                {post.caption || `[${post.postType}]`}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'week' && (
            <div className="grid gap-3 md:grid-cols-7">
              {range.days.map((day) => {
                const key = toLocalDateKey(day);
                const dayPosts = postsByDay.get(key) || [];
                const isToday = key === todayKey;

                return (
                  <div
                    key={key}
                    className={`rounded-xl border bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                      isToday ? 'border-[#6366F1] ring-1 ring-[#6366F1]/25' : 'border-[#E2E8F0]'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        isToday ? 'text-[#6366F1]' : 'text-[#111827]'
                      }`}
                    >
                      {day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                    </p>
                    <div className="mt-3 space-y-2">
                      {dayPosts.length === 0 ? (
                        <p className="text-xs text-[#94A3B8]">No posts</p>
                      ) : (
                        dayPosts.map((post) => (
                          <button
                            key={post.id}
                            type="button"
                            onClick={() => openDetail(post.id)}
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 p-2.5 text-left transition hover:border-[#6366F1] hover:bg-white"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold text-[#111827]">
                                {formatLocalTimeOnly(post.scheduledAt)}
                              </span>
                              <PlatformIcon
                                platform={post.platform}
                                className={`h-3.5 w-3.5 ${
                                  post.platform === 'instagram' ? 'text-[#8B5CF6]' : 'text-[#6366F1]'
                                }`}
                              />
                            </div>
                            <div className="mt-1.5">
                              <StatusBadge status={post.status} />
                            </div>
                            <p className="mt-1.5 truncate text-[11px] font-medium text-[#64748B]">
                              {post.accountLabel}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-xs text-[#111827]">
                              {post.caption || `[${post.postType}]`}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === 'day' && (
            <Card>
              <h3 className="mb-4 text-sm font-semibold text-[#111827]">
                Daily Schedule · {range.title}
              </h3>
              {(postsByDay.get(toLocalDateKey(anchorDate)) || []).length === 0 ? (
                <EmptyState
                  title="No posts scheduled for this day"
                  description="Pick another date or schedule a new Facebook or Instagram post."
                  action={
                    <Link
                      to="/create?timing=schedule"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#6366F1] px-3.5 text-xs font-medium text-white hover:bg-[#4F46E5]"
                    >
                      <IconCreate className="h-3.5 w-3.5" />
                      Schedule Post
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-3">
                  {(postsByDay.get(toLocalDateKey(anchorDate)) || []).map((post) => (
                    <div
                      key={post.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4 transition hover:bg-white"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#111827]">
                            <IconClock className="h-3.5 w-3.5 text-[#6366F1]" />
                            {formatLocalTimeOnly(post.scheduledAt)}
                          </span>
                          <PlatformBadge platform={post.platform} />
                          <StatusBadge status={post.status} />
                          <span className="text-xs font-medium text-[#64748B]">{post.accountLabel}</span>
                        </div>
                        <p className="mt-1.5 text-sm text-[#111827]">{post.caption || `[${post.postType}]`}</p>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => openDetail(post.id)}>
                        View / Manage
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          <Card padding="p-0" className="overflow-hidden">
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[#111827]">
                Scheduled Posts in Range ({posts.length})
              </h3>
            </div>
            {posts.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No scheduled posts in this date range"
                  description="Schedule a post from Create Post or adjust the calendar filters."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
                  <thead className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    <tr>
                      <th className="px-4 py-3">Scheduled Time</th>
                      <th className="px-4 py-3">Platform & Account</th>
                      <th className="px-4 py-3">Content</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                    {posts.map((post) => (
                      <tr key={post.id} className="transition-colors hover:bg-[#F8FAFC]">
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-[#111827]">
                          {formatLocalDateTime(post.scheduledAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <PlatformBadge platform={post.platform} />
                            <span className="text-xs font-medium text-[#111827]">{post.accountLabel}</span>
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3 text-xs text-[#64748B]">
                          <p className="line-clamp-2 break-words">{post.caption || `[${post.postType}]`}</p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={post.status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isLoadingDetail}
                            onClick={() => openDetail(post.id)}
                          >
                            View / Manage
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <Modal
        isOpen={Boolean(selectedDetail?.scheduledPost)}
        onClose={() => {
          setSelectedDetail(null);
          setConfirmingCancel(false);
        }}
        title={selectedDetail?.scheduledPost?.accountLabel || 'Scheduled Post'}
        subtitle={
          selectedDetail?.scheduledPost ? (
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <PlatformBadge platform={selectedDetail.scheduledPost.platform} />
              <StatusBadge status={selectedDetail.scheduledPost.status} />
              <span>
                Local: {formatLocalDateTime(selectedDetail.scheduledPost.scheduledAt)} · UTC:{' '}
                <code>{selectedDetail.scheduledPost.scheduledAt}</code>
              </span>
            </div>
          ) : null
        }
      >
        {selectedDetail?.scheduledPost && (
          <div className="space-y-4">
            {detailError && <ErrorAlert message={detailError} />}

            {selectedDetail.scheduledPost.previewUrl && (
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                <img
                  src={selectedDetail.scheduledPost.previewUrl}
                  alt="Scheduled media preview"
                  className="mx-auto max-h-64 object-contain"
                />
              </div>
            )}

            {!isEditing ? (
              <div className="space-y-4 text-sm">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    Caption / Text
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[#111827]">
                    {selectedDetail.scheduledPost.caption || '(No caption)'}
                  </p>
                </div>

                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E2E8F0] p-3">
                    <span className="text-[#64748B]">Retries</span>
                    <p className="mt-0.5 font-medium text-[#111827]">
                      {selectedDetail.scheduledPost.retryCount} / {selectedDetail.scheduledPost.maxRetries}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] p-3">
                    <span className="text-[#64748B]">Published Media ID</span>
                    <p className="mt-0.5 font-mono text-[#111827]">
                      {selectedDetail.scheduledPost.publishedMediaId || '—'}
                    </p>
                  </div>
                  {selectedDetail.scheduledPost.publishedAt && (
                    <div className="rounded-xl border border-[#E2E8F0] p-3 sm:col-span-2">
                      <span className="text-[#64748B]">Published At</span>
                      <p className="mt-0.5 font-medium text-[#111827]">
                        {formatLocalDateTime(selectedDetail.scheduledPost.publishedAt)}
                      </p>
                    </div>
                  )}
                  {selectedDetail.scheduledPost.errorMessage && (
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 sm:col-span-2 text-[#991B1B]">
                      <span className="font-semibold">Last Error</span>
                      <p className="mt-0.5">{selectedDetail.scheduledPost.errorMessage}</p>
                    </div>
                  )}
                </div>

                {Array.isArray(selectedDetail.logs) && selectedDetail.logs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Execution Logs
                    </p>
                    <div className="max-h-40 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1.5">
                      {selectedDetail.logs.map((log) => (
                        <div key={log.id} className="flex items-start justify-between gap-2">
                          <span className="font-medium text-[#111827]">
                            [{log.operation}] {log.message}
                          </span>
                          <span
                            className={`shrink-0 font-mono ${
                              log.outcome === 'success' ? 'text-[#16A34A]' : 'text-[#DC2626]'
                            }`}
                          >
                            {log.httpStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedDetail.scheduledPost.status === 'pending' && confirmingCancel ? (
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 space-y-3">
                    <p className="text-xs font-medium text-[#991B1B]">
                      Are you sure you want to cancel this scheduled post? Cancelled posts will not be published.
                    </p>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isMutating}
                        onClick={() => setConfirmingCancel(false)}
                      >
                        Keep Post
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isMutating}
                        onClick={() => handleCancelPost(selectedDetail.scheduledPost.id)}
                      >
                        {isMutating ? 'Cancelling...' : 'Confirm Cancellation'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    {selectedDetail.scheduledPost.status === 'pending' && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={isMutating}
                          onClick={() => {
                            setConfirmingCancel(false);
                            setIsEditing(true);
                          }}
                        >
                          Edit / Reschedule
                        </Button>
                        <Button
                          variant="dangerOutline"
                          size="sm"
                          disabled={isMutating}
                          onClick={() => setConfirmingCancel(true)}
                        >
                          Cancel Schedule
                        </Button>
                      </>
                    )}
                    {selectedDetail.scheduledPost.status === 'failed' && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isMutating}
                        onClick={() => handleRetryPost(selectedDetail.scheduledPost.id)}
                      >
                        Retry Publishing Now
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSaveEdit} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="editDate" required>
                      New Date ({localTimeZone})
                    </FieldLabel>
                    <Input
                      id="editDate"
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="editTime" required>
                      New Time ({localTimeZone})
                    </FieldLabel>
                    <Input
                      id="editTime"
                      type="time"
                      value={editTime}
                      onChange={(e) => setEditTime(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel htmlFor="editCaption">Caption / Post Text</FieldLabel>
                  <Textarea
                    id="editCaption"
                    rows={3}
                    value={editCaption}
                    onChange={(e) => setEditCaption(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isMutating}
                    onClick={() => setIsEditing(false)}
                  >
                    Cancel Edit
                  </Button>
                  <Button type="submit" variant="primary" size="sm" disabled={isMutating}>
                    {isMutating ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
