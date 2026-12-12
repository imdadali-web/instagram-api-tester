import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  disconnectAccount,
  getAccounts,
  mockConnectAccount,
  verifyAccount,
} from '../services/apiClient.js';
import AccountStatusCard from '../components/AccountStatusCard.jsx';
import { EmptyState, ErrorAlert, LoadingState } from '../components/layout/StateFeedback.jsx';

export default function ConnectedAccountsPage({ serverMode, metaOauthEnabled = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [accounts, setAccounts] = useState([]);
  const [platformFilter, setPlatformFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [mockPlatform, setMockPlatform] = useState('instagram');
  const [mockDisplayName, setMockDisplayName] = useState('');

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getAccounts(platformFilter ? { platform: platformFilter } : {});
      setAccounts(res.data?.accounts || []);
    } catch (err) {
      setError(err.message || 'Failed to load connected accounts.');
    } finally {
      setIsLoading(false);
    }
  }, [platformFilter]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    const oauthState = searchParams.get('oauth');
    if (!oauthState) return;
    if (oauthState === 'connected') {
      const count = searchParams.get('count') || '0';
      const skipped = Number(searchParams.get('skippedPersonal') || '0');
      setNotice(
        `Meta OAuth succeeded: connected ${count} authorized account(s).${
          skipped > 0 ? ` Skipped ${skipped} unsupported personal Instagram account(s).` : ''
        }`
      );
    } else if (oauthState === 'error') {
      setError(searchParams.get('message') || 'Meta OAuth authorization failed.');
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  function handleStartMetaOAuth() {
    window.location.assign('/api/oauth/meta/start?redirectAfter=/accounts');
  }

  async function handleMockConnect(event) {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mockConnectAccount({
        platform: mockPlatform,
        displayName: mockDisplayName,
      });
      setMockDisplayName('');
      setNotice(`Connected simulated account "${res.data.account.displayName}".`);
      await loadAccounts();
    } catch (err) {
      setError(err.message || 'Failed to create mock account.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleVerify(accountId) {
    setIsBusy(true);
    setError(null);
    try {
      await verifyAccount(accountId);
      setNotice('Account connection status verified.');
      await loadAccounts();
    } catch (err) {
      setError(err.message || 'Verification failed.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDisconnect(account) {
    setIsBusy(true);
    setError(null);
    try {
      await disconnectAccount(account.id);
      setNotice(`Disconnected "${account.displayName}" and removed stored credentials.`);
      await loadAccounts();
    } catch (err) {
      setError(err.message || 'Disconnect failed.');
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Connected Accounts
          </h1>
          <p className="text-sm text-slate-600">
            Connect Instagram Professional accounts and Facebook Pages via official Meta OAuth.
            Passwords are never collected.
          </p>
        </div>

        <button
          type="button"
          onClick={handleStartMetaOAuth}
          disabled={!metaOauthEnabled}
          title={
            !metaOauthEnabled
              ? 'Set META_OAUTH_ENABLED=true with Meta App credentials to connect via Meta OAuth'
              : 'Connect via official Meta OAuth'
          }
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          Connect Meta Account (OAuth)
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </div>
      )}

      <ErrorAlert message={error} onRetry={loadAccounts} />

      {serverMode === 'mock' && (
        <form
          onSubmit={handleMockConnect}
          className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900">Mock Mode Account Simulator</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Simulate connecting client Instagram Professional accounts or Facebook Pages locally.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="mockPlatform" className="block text-xs font-medium text-slate-700">
                Platform
              </label>
              <select
                id="mockPlatform"
                value={mockPlatform}
                onChange={(e) => setMockPlatform(e.target.value)}
                className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="instagram">Instagram Professional</option>
                <option value="facebook_page">Facebook Page</option>
              </select>
            </div>
            <div className="min-w-[200px] flex-1">
              <label htmlFor="mockName" className="block text-xs font-medium text-slate-700">
                Display Name (optional)
              </label>
              <input
                id="mockName"
                type="text"
                value={mockDisplayName}
                onChange={(e) => setMockDisplayName(e.target.value)}
                placeholder="e.g., Acme Brand Official"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isBusy}
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              Connect Mock Account
            </button>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="platformFilter" className="text-xs font-medium text-slate-600">
            Filter platform:
          </label>
          <select
            id="platformFilter"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="">All Platforms</option>
            <option value="instagram">Instagram Professional</option>
            <option value="facebook_page">Facebook Pages</option>
          </select>
        </div>
        <span className="text-xs text-slate-500">{accounts.length} account(s)</span>
      </div>

      {isLoading ? (
        <LoadingState message="Loading connected accounts..." />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No connected accounts yet"
          description={
            serverMode === 'mock'
              ? 'Use the Mock Mode Account Simulator above to add Instagram Professional or Facebook Page test accounts.'
              : 'Click Connect Meta Account above to authorize an Instagram Professional account or Facebook Page.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {accounts.map((acc) => (
            <AccountStatusCard
              key={acc.id}
              account={acc}
              onVerify={handleVerify}
              onDisconnect={handleDisconnect}
              isBusy={isBusy}
            />
          ))}
        </div>
      )}
    </div>
  );
}
