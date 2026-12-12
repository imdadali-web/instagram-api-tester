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
import { IconAccounts } from '../components/ui/Icons.jsx';
import { Button, Card, FieldLabel, Input, Select, Tooltip } from '../components/ui/Primitives.jsx';
import { useToast } from '../components/ui/ToastProvider.jsx';

export default function ConnectedAccountsPage({ serverMode, metaOauthEnabled = false }) {
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [accounts, setAccounts] = useState([]);
  const [platformFilter, setPlatformFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);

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
      addToast({
        title: `Meta OAuth connected ${count} account(s)`,
        description:
          skipped > 0 ? `Skipped ${skipped} unsupported personal Instagram account(s).` : null,
      });
    } else if (oauthState === 'error') {
      setError(searchParams.get('message') || 'Meta OAuth authorization failed.');
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, addToast]);

  function handleStartMetaOAuth() {
    window.location.assign('/api/oauth/meta/start?redirectAfter=/accounts');
  }

  async function handleMockConnect(event) {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      const res = await mockConnectAccount({
        platform: mockPlatform,
        displayName: mockDisplayName,
      });
      setMockDisplayName('');
      addToast({ title: `Connected "${res.data.account.displayName}"` });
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
      addToast({ title: 'Account connection status verified' });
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
      addToast({
        title: `Disconnected "${account.displayName}"`,
        description: 'Stored access credentials removed from database.',
        variant: 'warning',
      });
      await loadAccounts();
    } catch (err) {
      setError(err.message || 'Disconnect failed.');
    } finally {
      setIsBusy(false);
    }
  }

  const oauthButton = (
    <Button
      variant="primary"
      size="md"
      onClick={handleStartMetaOAuth}
      disabled={!metaOauthEnabled}
    >
      Connect Meta Account (OAuth)
    </Button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
            Connected Accounts
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Authorize Instagram Professional accounts and Facebook Pages via official Meta OAuth.
            Passwords are never collected.
          </p>
        </div>

        {!metaOauthEnabled ? (
          <Tooltip content="Enable META_OAUTH_ENABLED=true with Meta App credentials to connect via OAuth">
            <span>{oauthButton}</span>
          </Tooltip>
        ) : (
          oauthButton
        )}
      </div>

      <ErrorAlert message={error} onRetry={loadAccounts} />

      {serverMode === 'mock' && (
        <Card padding="p-5" className="border-[#FDE68A]">
          <form onSubmit={handleMockConnect}>
            <h2 className="text-sm font-semibold text-[#111827]">Mock Mode Account Simulator</h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Simulate connecting client Instagram Professional accounts or Facebook Pages locally.
            </p>
            <div className="mt-3.5 flex flex-wrap items-end gap-3">
              <div>
                <FieldLabel htmlFor="mockPlatform">Platform</FieldLabel>
                <Select
                  id="mockPlatform"
                  value={mockPlatform}
                  onChange={(e) => setMockPlatform(e.target.value)}
                  className="mt-1 h-9 py-1.5"
                >
                  <option value="instagram">Instagram Professional</option>
                  <option value="facebook_page">Facebook Page</option>
                </Select>
              </div>
              <div className="min-w-[200px] flex-1">
                <FieldLabel htmlFor="mockName" optional>
                  Display Name
                </FieldLabel>
                <Input
                  id="mockName"
                  type="text"
                  value={mockDisplayName}
                  onChange={(e) => setMockDisplayName(e.target.value)}
                  placeholder="e.g., Acme Brand Official"
                  className="mt-1"
                />
              </div>
              <Button type="submit" variant="warning" disabled={isBusy}>
                Connect Mock Account
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FieldLabel htmlFor="platformFilter" className="text-[#64748B]">
            Platform:
          </FieldLabel>
          <Select
            id="platformFilter"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="h-8 py-1 text-xs"
          >
            <option value="">All Platforms</option>
            <option value="instagram">Instagram Professional</option>
            <option value="facebook_page">Facebook Pages</option>
          </Select>
        </div>
        <span className="text-xs font-medium text-[#64748B]">{accounts.length} account(s)</span>
      </div>

      {isLoading ? (
        <LoadingState variant="cards" message="Loading connected accounts..." />
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={<IconAccounts className="h-5 w-5" />}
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
