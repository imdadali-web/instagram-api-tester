import { Badge } from './ui/Primitives.jsx';

export default function PublishResultBanner({ result, error }) {
  if (!result && !error) {
    return null;
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-5 text-[#991B1B]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Publishing Failed</h3>
          {error.failedStage && <Badge variant="error">Stage: {error.failedStage}</Badge>}
        </div>
        <p className="mt-1.5 text-sm text-[#991B1B]">{error.message}</p>
        {error.code && (
          <p className="mt-2 font-mono text-xs text-[#DC2626]">Error code: {error.code}</p>
        )}
      </section>
    );
  }

  const isSuccess = Boolean(result.published);
  const isMock = Boolean(result.isMock || result.mode === 'mock');

  return (
    <section
      role="status"
      className={`rounded-xl border p-5 ${
        isMock
          ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
          : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {isMock
            ? 'Simulated Publish Completed (Mock Mode)'
            : isSuccess
            ? 'Post Published Successfully'
            : 'Publishing Completed'}
        </h3>
        <Badge variant={isMock ? 'warning' : 'success'} dot>
          {isMock ? 'MOCK — NOT POSTED LIVE' : 'LIVE'}
        </Badge>
      </div>

      {isMock && (
        <p className="mt-1.5 text-xs text-[#92400E]">
          Mock Mode is active. No real post was created on Instagram or Facebook.
        </p>
      )}

      <dl className="mt-3 grid gap-2.5 text-sm sm:grid-cols-2">
        {result.publishedMediaId && (
          <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
            <dt className="text-xs font-medium text-[#64748B]">Published Media / Post ID</dt>
            <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-[#111827]">
              {result.publishedMediaId}
            </dd>
          </div>
        )}
        {result.creationId && (
          <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
            <dt className="text-xs font-medium text-[#64748B]">Container Creation ID</dt>
            <dd className="mt-0.5 break-all font-mono text-xs text-[#111827]">
              {result.creationId}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
