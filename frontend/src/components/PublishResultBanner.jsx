export default function PublishResultBanner({ result, error }) {
  if (!result && !error) {
    return null;
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Publishing Failed</h3>
          {error.failedStage && (
            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-800">
              Stage: {error.failedStage}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-sm text-rose-800">{error.message}</p>
        {error.code && (
          <p className="mt-2 text-xs font-mono text-rose-700">Error code: {error.code}</p>
        )}
      </section>
    );
  }

  const isSuccess = Boolean(result.published);
  const isMock = Boolean(result.isMock || result.mode === 'mock');

  return (
    <section
      role="status"
      className={`rounded-2xl border p-5 shadow-sm ${
        isMock
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-emerald-200 bg-emerald-50 text-emerald-950'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">
          {isMock
            ? 'Simulated Publish Completed (Mock Mode)'
            : isSuccess
            ? 'Post Published Successfully'
            : 'Publishing Completed'}
        </h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isMock ? 'bg-amber-200 text-amber-900' : 'bg-emerald-200 text-emerald-900'
          }`}
        >
          {isMock ? 'MOCK — NOT POSTED LIVE' : 'LIVE'}
        </span>
      </div>

      {isMock && (
        <p className="mt-1.5 text-sm text-amber-900">
          Mock Mode is active. No real post was created on Instagram or Facebook.
        </p>
      )}

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {result.publishedMediaId && (
          <div className="rounded-xl bg-white/70 px-3.5 py-2">
            <dt className="text-xs font-medium text-slate-500">Published Media / Post ID</dt>
            <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-900 break-all">
              {result.publishedMediaId}
            </dd>
          </div>
        )}
        {result.creationId && (
          <div className="rounded-xl bg-white/70 px-3.5 py-2">
            <dt className="text-xs font-medium text-slate-500">Container Creation ID</dt>
            <dd className="mt-0.5 font-mono text-xs text-slate-800 break-all">
              {result.creationId}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
