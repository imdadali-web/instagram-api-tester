import { useCallback, useEffect, useState } from 'react';
import { getHistory, getHistoryDetail } from '../services/apiClient.js';
import { PlatformBadge } from '../components/PlatformBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';

export default function PublishingHistoryPage() {
  const [records, setRecords] = useState([]);
  const [platformFilter, setPlatformFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getHistory({
        platform: platformFilter || undefined,
        status: statusFilter || undefined,
      });
      setRecords(res.data?.records || []);
    } catch (err) {
      setError(err.message || 'Failed to load publishing history.');
    } finally {
      setIsLoading(false);
    }
  }, [platformFilter, statusFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleInspect(id) {
    setIsLoadingDetail(true);
    try {
      const res = await getHistoryDetail(id);
      setSelectedDetail(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load post details.');
    } finally {
      setIsLoadingDetail(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Publishing History
          </h1>
          <p className="text-sm text-slate-600">
            Read-only audit trail of published and failed post attempts across connected accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by platform"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="">All Platforms</option>
            <option value="instagram">Instagram</option>
            <option value="facebook_page">Facebook Page</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="">All Statuses</option>
            <option value="success">Published</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <ErrorAlert message={error} onRetry={loadHistory} />

      {isLoading ? (
        <LoadingState message="Loading publishing history..." />
      ) : records.length === 0 ? (
        <EmptyState
          title="No publishing history found"
          description="Completed publish attempts will appear here with status, timestamps, and returned media IDs."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Platform & Account</th>
                  <th className="px-4 py-3">Content / Caption</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Media ID</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <PlatformBadge platform={rec.platform} />
                          {rec.isMock && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              Mock
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-medium text-slate-800">
                          {rec.accountLabel}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-xs px-4 py-3 align-top text-xs text-slate-700">
                      <p className="line-clamp-2 break-words">
                        {rec.caption || `[${rec.postType}]`}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          rec.status === 'success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {rec.status === 'success' ? 'Published' : 'Failed'}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-slate-700">
                      {rec.publishedMediaId || '—'}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-500 whitespace-nowrap">
                      {new Date(rec.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <button
                        type="button"
                        onClick={() => handleInspect(rec.id)}
                        disabled={isLoadingDetail}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Post Details"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Post Details (Read-Only)</h2>
                <p className="text-xs text-slate-500">
                  {selectedDetail.record.accountLabel} ·{' '}
                  {new Date(selectedDetail.record.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <PlatformBadge platform={selectedDetail.record.platform} />
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    selectedDetail.record.status === 'success'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {selectedDetail.record.status === 'success' ? 'Published' : 'Failed'}
                </span>
                {selectedDetail.record.isMock && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    Mock Mode
                  </span>
                )}
              </div>

              <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="font-medium text-slate-500">Post Type</dt>
                  <dd className="mt-0.5 text-slate-900">{selectedDetail.record.postType}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Published Media ID</dt>
                  <dd className="mt-0.5 font-mono text-slate-900 break-all">
                    {selectedDetail.record.publishedMediaId || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Creation ID</dt>
                  <dd className="mt-0.5 font-mono text-slate-900 break-all">
                    {selectedDetail.record.creationId || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Media Reference</dt>
                  <dd className="mt-0.5 text-slate-900 break-all">
                    {selectedDetail.record.mediaReference || '—'}
                  </dd>
                </div>
              </dl>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Caption / Content
                </h3>
                <p className="mt-1 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 whitespace-pre-wrap break-words">
                  {selectedDetail.record.caption || '(No caption)'}
                </p>
              </div>

              {selectedDetail.record.errorMessage && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <strong>Failure ({selectedDetail.record.failedStage}):</strong>{' '}
                  {selectedDetail.record.errorMessage}
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Sanitized API Execution Logs
                </h3>
                {selectedDetail.logs?.length ? (
                  <div className="mt-2 space-y-2">
                    {selectedDetail.logs.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between font-medium text-slate-900">
                          <span>
                            {l.operation} ({l.method} {l.endpoint})
                          </span>
                          <span>HTTP {l.httpStatus}</span>
                        </div>
                        <p className="mt-1 text-slate-600">{l.message}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">No stage logs recorded.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
