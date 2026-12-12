import { AccountStatusBadge, PlatformBadge } from './PlatformBadge.jsx';
import { Button, Card } from './ui/Primitives.jsx';

export default function AccountStatusCard({
  account,
  onVerify,
  onDisconnect,
  isBusy = false,
}) {
  const isDisconnected = account.status === 'disconnected';

  return (
    <Card padding="p-5" className="flex flex-col justify-between transition hover:border-[#CBD5E1]">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <PlatformBadge platform={account.platform} />
          <AccountStatusBadge status={account.status} isMock={account.isMock} />
        </div>

        <h3 className="mt-3.5 text-base font-semibold text-[#111827]">{account.displayName}</h3>
        <p className="mt-0.5 text-sm text-[#64748B]">
          {account.username ? `@${account.username}` : `ID: ${account.externalAccountId}`}
        </p>

        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
          <div>
            <dt className="text-[#64748B]">Account Type</dt>
            <dd className="mt-0.5 font-medium capitalize text-[#111827]">{account.accountType}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">External ID</dt>
            <dd className="mt-0.5 truncate font-mono text-[#111827]">
              {account.externalAccountId}
            </dd>
          </div>
        </dl>

        {account.lastError && (
          <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
            {account.lastError}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3.5">
        {!isDisconnected && onVerify && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onVerify(account.id)}
            disabled={isBusy}
          >
            Verify Status
          </Button>
        )}
        {!isDisconnected && onDisconnect && (
          <Button
            variant="dangerOutline"
            size="sm"
            onClick={() => onDisconnect(account)}
            disabled={isBusy}
          >
            Disconnect
          </Button>
        )}
      </div>
    </Card>
  );
}
