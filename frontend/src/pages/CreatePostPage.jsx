import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  clearLogs as clearServerLogs,
  getAccounts,
  getHealth,
  getLogs,
  getMediaConfig,
  getProviders,
  publishPost,
} from '../services/apiClient.js';
import PostComposerCard from '../components/PostComposerCard.jsx';
import PublishResultBanner from '../components/PublishResultBanner.jsx';
import ApiLogsPanel from '../components/ApiLogsPanel.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';

export default function CreatePostPage() {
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
    setPublishError(null);

    try {
      const res = await publishPost(payload);
      setPublishResult(res.data?.result);
      if (Array.isArray(res.logs) && res.logs.length > 0) {
        setLogs((prev) => [...prev, ...res.logs]);
      }
      return true;
    } catch (err) {
      setPublishError(err);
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
    } finally {
      setIsClearingLogs(false);
    }
  }

  if (isLoading) {
    return <LoadingState message="Loading accounts and composer..." />;
  }

  const activeAccounts = accounts.filter((a) => a.status === 'active');

  return (
    <div className="space-y-6">
      <ErrorAlert message={loadError} onRetry={loadComposerData} />

      {activeAccounts.length === 0 ? (
        <EmptyState
          title="No active accounts ready to publish"
          description="Connect an active Instagram Professional account or Facebook Page before creating a post."
          action={
            <Link
              to="/accounts"
              className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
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
          onSubmit={handlePublish}
          isPublishing={isPublishing}
        />
      )}

      <PublishResultBanner result={publishResult} error={publishError} />
      <ApiLogsPanel logs={logs} onClear={handleClearLogs} isClearing={isClearingLogs} />
    </div>
  );
}
