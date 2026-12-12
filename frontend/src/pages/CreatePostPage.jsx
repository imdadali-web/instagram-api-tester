import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  clearLogs as clearServerLogs,
  createScheduledPost,
  getAccounts,
  getHealth,
  getLogs,
  getMediaConfig,
  getProviders,
  publishPost,
} from '../services/apiClient.js';
import { formatLocalDateTime } from '../utils/calendarUtils.js';
import PostComposerCard from '../components/PostComposerCard.jsx';
import PublishResultBanner from '../components/PublishResultBanner.jsx';
import ApiLogsPanel from '../components/ApiLogsPanel.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';
import { IconCheckCircle } from '../components/ui/Icons.jsx';
import { useToast } from '../components/ui/ToastProvider.jsx';

export default function CreatePostPage() {
  const { addToast } = useToast();
  const [searchParams] = useSearchParams();
  const initialTiming = searchParams.get('timing') === 'schedule' ? 'schedule' : 'now';

  const [accounts, setAccounts] = useState([]);
  const [providersById, setProvidersById] = useState({});
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [mediaConfig, setMediaConfig] = useState(null);
  const [publishMode, setPublishMode] = useState('mock');
  const [logs, setLogs] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const isPublishingRef = useRef(false);
  const [publishResult, setPublishResult] = useState(null);
  const [scheduledResult, setScheduledResult] = useState(null);
  const [publishError, setPublishError] = useState(null);
  const [isClearingLogs, setIsClearingLogs] = useState(false);

  const loadComposerData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [accRes, provRes, logsRes, mediaCfgRes, healthRes] = await Promise.all([
        getAccounts(),
        getProviders(),
        getLogs(),
        getMediaConfig().catch(() => null),
        getHealth().catch(() => null),
      ]);

      const fetchedAccounts = accRes.data?.accounts || [];
      setAccounts(fetchedAccounts);

      const map = {};
      for (const p of provRes.data?.providers || []) {
        map[p.id] = p;
      }
      setProvidersById(map);
      setLogs(logsRes.data?.logs || []);
      if (mediaCfgRes?.data) {
        setMediaConfig(mediaCfgRes.data);
      }
      if (healthRes?.data?.mode) {
        setPublishMode(healthRes.data.mode);
      }

      const firstActive = fetchedAccounts.find((a) => a.status === 'active');
      if (firstActive && !selectedAccountId) {
        setSelectedAccountId(firstActive.id);
      }
    } catch (err) {
      setLoadError(err.message || 'Failed to load composer dependencies.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    loadComposerData();
  }, [loadComposerData]);

  async function handlePublish(payload) {
    if (isPublishingRef.current) {
      return false;
    }
    isPublishingRef.current = true;
    setIsPublishing(true);
    setPublishResult(null);
    setScheduledResult(null);
    setPublishError(null);

    try {
      if (payload.publishTiming === 'schedule') {
        const res = await createScheduledPost({
          accountId: payload.accountId,
          mediaId: payload.mediaId,
          imageUrl: payload.imageUrl,
          caption: payload.caption,
          scheduledAt: payload.scheduledAt,
        });
        const sp = res.data?.scheduledPost || null;
        setScheduledResult(sp);
        addToast({
          title: 'Post scheduled',
          description: sp ? `Queued for ${formatLocalDateTime(sp.scheduledAt)}` : null,
        });
        const logsRes = await getLogs().catch(() => null);
        if (logsRes?.data?.logs) {
          setLogs(logsRes.data.logs);
        }
        return true;
      }

      const res = await publishPost(payload);
      setPublishResult(res.data?.result);
      addToast({ title: 'Post published' });
      if (Array.isArray(res.logs) && res.logs.length > 0) {
        setLogs((prev) => [...prev, ...res.logs]);
      }
      return true;
    } catch (err) {
      setPublishError(err);
      addToast({
        title: 'Operation failed',
        description: err.message,
        variant: 'error',
      });
      if (Array.isArray(err.logs) && err.logs.length > 0) {
        setLogs((prev) => [...prev, ...err.logs]);
      }
      if (err.code === 'TOKEN_EXPIRED') {
        loadComposerData();
      }
      return false;
    } finally {
      isPublishingRef.current = false;
      setIsPublishing(false);
    }
  }

  async function handleClearLogs() {
    setIsClearingLogs(true);
    try {
      await clearServerLogs();
      setLogs([]);
      addToast({ title: 'Operation logs cleared' });
    } finally {
      setIsClearingLogs(false);
    }
  }

  if (isLoading) {
    return <LoadingState variant="cards" message="Loading accounts and composer..." />;
  }

  const activeAccounts = accounts.filter((a) => a.status === 'active');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#111827]">Create Post</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Compose content, preview formatting side-by-side, and publish immediately or schedule in advance.
        </p>
      </div>

      <ErrorAlert message={loadError} onRetry={loadComposerData} />

      {activeAccounts.length === 0 ? (
        <EmptyState
          title="No active accounts ready to publish"
          description="Connect an active Instagram Professional account or Facebook Page before creating a post."
          action={
            <Link
              to="/accounts"
              className="inline-flex h-9 items-center rounded-lg bg-[#6366F1] px-4 text-xs font-medium text-white hover:bg-[#4F46E5]"
            >
              Go to Connected Accounts
            </Link>
          }
        />
      ) : (
        <PostComposerCard
          accounts={accounts}
          providersById={providersById}
          selectedAccountId={selectedAccountId}
          onSelectAccount={setSelectedAccountId}
          mediaConfig={mediaConfig}
          publishMode={publishMode}
          initialTiming={initialTiming}
          onSubmit={handlePublish}
          isPublishing={isPublishing}
        />
      )}

      {scheduledResult && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-5 py-4 text-sm text-[#312E81]"
        >
          <div className="flex items-start gap-3">
            <IconCheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#6366F1]" />
            <div>
              <p className="font-semibold text-[#111827]">Post scheduled successfully</p>
              <p className="mt-0.5 text-xs text-[#4338CA]">
                {scheduledResult.accountLabel} · Will publish at{' '}
                <strong>{formatLocalDateTime(scheduledResult.scheduledAt)}</strong>
              </p>
            </div>
          </div>
          <Link
            to="/calendar"
            className="inline-flex h-8 items-center rounded-lg bg-[#6366F1] px-3.5 text-xs font-medium text-white hover:bg-[#4F46E5]"
          >
            View Publishing Calendar →
          </Link>
        </div>
      )}

      <PublishResultBanner result={publishResult} error={publishError} />

      <ApiLogsPanel logs={logs} onClear={handleClearLogs} isClearing={isClearingLogs} />
    </div>
  );
}
