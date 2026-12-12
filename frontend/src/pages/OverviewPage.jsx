import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getOverview } from '../services/apiClient.js';
import { PlatformBadge } from '../components/PlatformBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';

export default function OverviewPage() {
  const [overview, setOverview] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getOverview();
      setOverview(res.data);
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
    return <LoadingState message="Loading dashboard overview..." />;
  }

  const stats = overview?.accountStats || { total: 0, active: 0, attentionNeeded: 0, byPlatform: {} };
  const recent = overview?.recentHistory || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Overview</h1>
          <p className="text-sm text-slate-600">
            Connected social accounts and recent publishing activity across platforms.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/accounts"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Connect Account
          </Link>
          <Link
            to="/create"
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Create Post
          </Link>
        </div>
      </div>

      <ErrorAlert message={error} onRetry={loadOverview} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Accounts</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Active Connections</p>
          <p className="mt-2 text-2xl font-semibold text-emerald-700">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Instagram Professional</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {stats.byPlatform?.instagram || 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Facebook Pages</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {stats.byPlatform?.facebook_page || 0}
          </p>
        </div>
      </div>

      {stats.attentionNeeded > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {stats.attentionNeeded} connected account(s) have expired or errored tokens. Visit{' '}
          <Link to="/accounts" className="font-semibold underline">
            Connected Accounts
          </Link>{' '}
          to verify or reconnect.
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Recent Publishing Activity</h2>
          <Link to="/history" className="text-xs font-medium text-slate-700 hover:underline">
            View all history →
          </Link>
        </div>

        {recent.length === 0 ? (
          <EmptyState
            title="No posts published yet"
            description="Connect an Instagram Professional account or Facebook Page and publish your first post."
            action={
              <Link
                to="/create"
                className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Go to Create Post
              </Link>
            }
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {recent.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <PlatformBadge platform={item.platform} />
                    <span className="font-medium text-slate-900">{item.accountLabel}</span>
                    {item.isMock && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        Mock
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-600">
                    {item.caption || `[${item.postType}]`}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      item.status === 'success'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {item.status === 'success' ? 'Published' : 'Failed'}
                  </span>
                  <time className="text-xs text-slate-500">
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
