import { Badge, Button, Card, CardHeader } from './ui/Primitives.jsx';

export default function ApiLogsPanel({ logs = [], onClear, isClearing = false }) {
  return (
    <Card>
      <CardHeader
        title="API Operation Logs"
        description="Transient, sanitized session diagnostics (all tokens and secrets redacted)."
        action={
          logs.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={onClear} disabled={isClearing}>
              {isClearing ? 'Clearing...' : 'Clear Logs'}
            </Button>
          ) : null
        }
      />

      <div className="mt-4">
        {logs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-8 text-center text-sm text-[#64748B]">
            No API operations recorded in this session yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {[...logs].reverse().map((entry) => {
              const isSuccess = entry.outcome === 'success';
              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/80 px-4 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={isSuccess ? 'success' : 'error'} dot>
                        {isSuccess ? 'SUCCESS' : 'ERROR'} · HTTP {entry.httpStatus}
                      </Badge>
                      <span className="font-medium text-[#111827]">{entry.operation}</span>
                      <span className="rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-xs text-[#64748B]">
                        {entry.method} {entry.endpoint}
                      </span>
                      <Badge variant={entry.mode === 'mock' ? 'warning' : 'indigo'}>
                        {entry.mode}
                      </Badge>
                    </div>
                    <time className="text-xs text-[#64748B]">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </time>
                  </div>
                  <p className="mt-1.5 break-words text-xs text-[#475569]">{entry.message}</p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
