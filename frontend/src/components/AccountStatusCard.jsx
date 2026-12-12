import { AccountStatusBadge, PlatformBadge } from './PlatformBadge.jsx';

export default function AccountStatusCard({
  account,
  onVerify,
  onDisconnect,
  isBusy = false,
}) {
  const isDisconnected = account.status === 'disconnected';

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <PlatformBadge platform={account.platform} />
          <AccountStatusBadge status={account.status} isMock={account.isMock} />
        </div>

        <h3 className="mt-3 text-base font-semibold text-slate-900">{account.displayName}</h3>
        <p className="mt-0.5 text-sm text-slate-500">
          {account.username ? `@${account.username}` : `ID: ${account.externalAccountId}`}
        </p>

        <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
          <div>
            <dt className="text-slate-500">Account Type</dt>
            <dd className="mt-0.5 font-medium capitalize text-slate-800">{account.accountType}</dd>
          </div>
          <div>
            <dt className="text-slate-500">External ID</dt>
            <dd className="mt-0.5 truncate font-mono text-slate-800">
              {account.externalAccountId}
            </dd>
          </div>
        </dl>

        {account.lastError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {account.lastError}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
        {!isDisconnected && onVerify && (
          <button
            type="button"
            onClick={() => onVerify(account.id)}
            disabled={isBusy}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Verify Status
          </button>
        )}
        {!isDisconnected && onDisconnect && (
          <button
            type="button"
            onClick={() => onDisconnect(account)}
            disabled={isBusy}
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            Disconnect
          </button>
        )}
      </div>
    </article>
  );
}
