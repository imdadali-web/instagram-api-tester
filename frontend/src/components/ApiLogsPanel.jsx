export default function ApiLogsPanel({ logs = [], onClear, isClearing = false }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">API Operation Logs</h2>
          <p className="text-sm text-slate-600">
            Transient, sanitized session diagnostics (all tokens and secrets redacted).
          </p>
        </div>

        {logs.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            disabled={isClearing}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isClearing ? 'Clearing...' : 'Clear Logs'}
          </button>
        )}
      </div>

      {logs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          No API operations recorded in this session yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {[...logs].reverse().map((entry) => {
            const isSuccess = entry.outcome === 'success';
            return (
              <article
                key={entry.id}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        isSuccess
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {isSuccess ? 'SUCCESS' : 'ERROR'} · HTTP {entry.httpStatus}
                    </span>
                    <span className="font-medium text-slate-900">{entry.operation}</span>
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                      {entry.method} {entry.endpoint}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                        entry.mode === 'mock'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {entry.mode}
                    </span>
                  </div>
                  <time className="text-xs text-slate-500">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </time>
                </div>
                <p className="mt-1.5 text-xs text-slate-700 break-words">{entry.message}</p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
