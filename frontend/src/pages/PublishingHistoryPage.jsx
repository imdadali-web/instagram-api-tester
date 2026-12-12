import { useCallback, useEffect, useState } from 'react';
import { getHistory, getHistoryDetail } from '../services/apiClient.js';
import { PlatformBadge } from '../components/PlatformBadge.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';
import { IconHistory } from '../components/ui/Icons.jsx';
import { Badge, Button, Card, Modal, Select } from '../components/ui/Primitives.jsx';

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
            Publishing History
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Read-only audit trail of published and failed post attempts across connected accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by platform"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="h-9 py-1.5 text-xs"
          >
            <option value="">All Platforms</option>
            <option value="instagram">Instagram</option>
            <option value="facebook_page">Facebook Page</option>
          </Select>

          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="success">Published</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
      </div>

      <ErrorAlert message={error} onRetry={loadHistory} />

      {isLoading ? (
        <LoadingState variant="table" message="Loading publishing history..." />
      ) : records.length === 0 ? (
        <EmptyState
          icon={<IconHistory className="h-5 w-5" />}
          title="No publishing history found"
          description="Completed publish attempts will appear here with status, timestamps, and returned media IDs."
        />
      ) : (
        <Card padding="p-0" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Platform & Account</th>
                  <th className="px-4 py-3">Content / Caption</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Media ID</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] bg-white">
                {records.map((rec) => (
                  <tr key={rec.id} className="transition-colors hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <PlatformBadge platform={rec.platform} />
                          {rec.isMock && <Badge variant="warning">Mock</Badge>}
                        </div>
                        <span className="text-xs font-medium text-[#111827]">{rec.accountLabel}</span>
                      </div>
                    </td>
                    <td className="max-w-xs px-4 py-3 align-top text-xs text-[#64748B]">
                      <p className="line-clamp-2 break-words">{rec.caption || `[${rec.postType}]`}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Badge variant={rec.status === 'success' ? 'success' : 'error'} dot>
                        {rec.status === 'success' ? 'Published' : 'Failed'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-[#111827]">
                      {rec.publishedMediaId || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top text-xs text-[#64748B]">
                      {new Date(rec.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleInspect(rec.id)}
                        disabled={isLoadingDetail}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        isOpen={Boolean(selectedDetail?.record)}
        onClose={() => setSelectedDetail(null)}
        title="Post Details (Read-Only)"
        subtitle={
          selectedDetail?.record
            ? `${selectedDetail.record.accountLabel} · ${new Date(
                selectedDetail.record.createdAt
              ).toLocaleString()}`
            : null
        }
      >
        {selectedDetail?.record && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={selectedDetail.record.platform} />
              <Badge variant={selectedDetail.record.status === 'success' ? 'success' : 'error'} dot>
                {selectedDetail.record.status === 'success' ? 'Published' : 'Failed'}
              </Badge>
              {selectedDetail.record.isMock && <Badge variant="warning">Mock Mode</Badge>}
            </div>

            <dl className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-medium text-[#64748B]">Post Type</dt>
                <dd className="mt-0.5 font-medium text-[#111827]">{selectedDetail.record.postType}</dd>
              </div>
              <div>
                <dt className="font-medium text-[#64748B]">Published Media ID</dt>
                <dd className="mt-0.5 break-all font-mono text-[#111827]">
                  {selectedDetail.record.publishedMediaId || '—'}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-[#64748B]">Creation ID</dt>
                <dd className="mt-0.5 break-all font-mono text-[#111827]">
                  {selectedDetail.record.creationId || '—'}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-[#64748B]">Media Reference</dt>
                <dd className="mt-0.5 break-all text-[#111827]">
                  {selectedDetail.record.mediaReference || '—'}
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Caption / Content
              </h3>
              <p className="mt-1.5 whitespace-pre-wrap break-words rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs text-[#111827]">
                {selectedDetail.record.caption || '(No caption)'}
              </p>
            </div>

            {selectedDetail.record.errorMessage && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                <strong>Failure ({selectedDetail.record.failedStage}):</strong>{' '}
                {selectedDetail.record.errorMessage}
              </div>
            )}

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Sanitized API Execution Logs
              </h3>
              {selectedDetail.logs?.length ? (
                <div className="mt-2 space-y-2">
                  {selectedDetail.logs.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#111827]">{l.operation}</span>
                        <Badge variant={l.outcome === 'success' ? 'success' : 'error'}>
                          {l.outcome} · HTTP {l.httpStatus}
                        </Badge>
                      </div>
                      <p className="mt-1 break-words text-[#64748B]">{l.message}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-xs text-[#64748B]">No stage logs linked to this entry.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
