export default function AccountStatusCard({ accountSummary, isLoading, onRefresh }) {
  const mode = accountSummary?.mode;
  const ready = Boolean(accountSummary?.ready);
  const account = accountSummary?.account;
  const warning = accountSummary?.warning;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Instagram Account Context</h2>
          <p className="text-sm text-slate-600">
            Server-managed target account and active publishing mode.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {mode && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                mode === 'mock'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-100 text-emerald-900'
              }`}
            >
              {mode === 'mock' ? 'MOCK MODE' : 'LIVE MODE'}
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isLoading ? 'Checking...' : 'Refresh'}
          </button>
        </div>
      </div>

      {isLoading && !accountSummary ? (
        <p className="mt-4 text-sm text-slate-500">Loading target account status...</p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="text-xs font-medium text-slate-500">Status</div>
              <div
                className={`mt-0.5 text-sm font-semibold ${
                  ready ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {ready ? 'Ready to Publish' : 'Unavailable'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="text-xs font-medium text-slate-500">Instagram Username</div>
              <div className="mt-0.5 text-sm font-medium text-slate-900 break-all">
                {account?.username ? `@${account.username}` : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="text-xs font-medium text-slate-500">Instagram Account ID</div>
              <div className="mt-0.5 font-mono text-xs text-slate-900 break-all">
                {account?.igUserId || '—'}
              </div>
            </div>
          </div>

          {warning && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {warning}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
