import { useCallback, useEffect, useState } from 'react';
import AccountStatusCard from './components/AccountStatusCard.jsx';
import ApiLogsPanel from './components/ApiLogsPanel.jsx';
import PostComposerCard from './components/PostComposerCard.jsx';
import PublishResultBanner from './components/PublishResultBanner.jsx';
import {
  clearLogs as clearServerLogs,
  getAccount,
  getLogs,
  publishPost,
} from './services/apiClient.js';

export default function App() {
  const [accountSummary, setAccountSummary] = useState(null);
  const [isLoadingAccount, setIsLoadingAccount] = useState(true);
  const [accountLoadError, setAccountLoadError] = useState(null);

  const [imageUrl, setImageUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState(null);
  const [publishError, setPublishError] = useState(null);

  const [logs, setLogs] = useState([]);
  const [isClearingLogs, setIsClearingLogs] = useState(false);

  const loadDashboardState = useCallback(async () => {
    setIsLoadingAccount(true);
    setAccountLoadError(null);
    try {
      const [accountRes, logsRes] = await Promise.all([getAccount(), getLogs()]);
      setAccountSummary(accountRes.data);
      setLogs(logsRes.data?.logs || []);
    } catch (err) {
      setAccountLoadError(err.message || 'Unable to load backend account status.');
    } finally {
      setIsLoadingAccount(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardState();
  }, [loadDashboardState]);

  async function handlePublish() {
    setIsPublishing(true);
    setPublishResult(null);
    setPublishError(null);

    try {
      const response = await publishPost({ imageUrl, caption });
      setPublishResult(response.data);
      if (Array.isArray(response.logs) && response.logs.length > 0) {
        setLogs((prev) => [...prev, ...response.logs]);
      }
    } catch (err) {
      setPublishError(err);
      if (Array.isArray(err.logs) && err.logs.length > 0) {
        setLogs((prev) => [...prev, ...err.logs]);
      }
    } finally {
      setIsPublishing(false);
    }
  }

  async function handleClearLogs() {
    setIsClearingLogs(true);
    try {
      await clearServerLogs();
      setLogs([]);
    } catch {
      // Keep UI responsive even if backend restarted
      setLogs([]);
    } finally {
      setIsClearingLogs(false);
    }
  }

  const isMockMode = accountSummary?.mode === 'mock';
  const isReadyToPublish = Boolean(accountSummary?.ready) && !accountLoadError;
  const composerDisabledReason = accountLoadError
    ? accountLoadError
    : accountSummary && !accountSummary.ready
    ? 'Live publishing is paused until valid Instagram account details are available.'
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Instagram API Tester
            </h1>
            <p className="text-xs text-slate-500">V1 Single-Image Content Publishing Demo</p>
          </div>
          {accountSummary?.mode && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isMockMode
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-100 text-emerald-900'
              }`}
            >
              {isMockMode ? 'MOCK MODE' : 'LIVE MODE'}
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        {isMockMode && (
          <div
            role="status"
            className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-sm text-amber-950"
          >
            <strong>Mock Mode Active:</strong> Posts submitted here are simulated on the backend and
            will <strong>not</strong> be published to Instagram.
          </div>
        )}

        <AccountStatusCard
          accountSummary={accountSummary}
          isLoading={isLoadingAccount}
          onRefresh={loadDashboardState}
        />

        <PostComposerCard
          imageUrl={imageUrl}
          onImageUrlChange={setImageUrl}
          caption={caption}
          onCaptionChange={setCaption}
          onSubmit={handlePublish}
          isPublishing={isPublishing}
          disabled={!isReadyToPublish}
          disabledReason={composerDisabledReason}
        />

        <PublishResultBanner result={publishResult} error={publishError} />

        <ApiLogsPanel logs={logs} onClear={handleClearLogs} isClearing={isClearingLogs} />
      </main>
    </div>
  );
}
