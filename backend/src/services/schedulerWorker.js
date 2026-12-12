const TRANSIENT_ERROR_CODES = new Set([
  'MEDIA_CONTAINER_TIMEOUT',
  'MEDIA_CONTAINER_ERROR',
  'MEDIA_CONTAINER_STATUS_FAILED',
  'MEDIA_PUBLISH_FAILED',
  'PROVIDER_PUBLISH_FAILED',
  'STORAGE_ERROR',
]);

function isTransientPublishError(err) {
  const status = Number(err?.statusCode);
  if (Number.isFinite(status) && status >= 500) {
    return true;
  }
  return TRANSIENT_ERROR_CODES.has(err?.code);
}

/**
 * Background scheduler worker that recovers interrupted jobs on startup, detects due posts,
 * claims them atomically to avoid duplicate execution, invokes publishService, and bounds retries.
 */
export function createSchedulerWorker({
  config,
  scheduledPostRepo,
  publishService,
  logService,
  isDbOpen = () => true,
  retryBackoffMs = 30000,
}) {
  let timer = null;
  let tickInProgress = false;

  async function processJob(job) {
    if (!isDbOpen()) {
      return { outcome: 'skipped_closed' };
    }

    if (!scheduledPostRepo.claimForProcessing(job.id)) {
      return { outcome: 'already_claimed' };
    }

    try {
      const { historyRecord, result } = await publishService.publishToAccount({
        workspaceId: job.workspaceId,
        accountId: job.accountId,
        rawPayload: {
          mediaId: job.mediaId,
          imageUrl: job.imageUrl,
          caption: job.caption,
          idempotencyKey: `sched_${job.id}_attempt_${job.retryCount}`,
        },
      });

      if (!result?.published) {
        throw new Error('Publishing provider did not confirm publication.');
      }

      scheduledPostRepo.markPublished(job.id, {
        publishedAt: new Date().toISOString(),
        historyId: historyRecord?.id || null,
        publishedMediaId: result.publishedMediaId || null,
      });

      logService?.addLog({
        historyId: historyRecord?.id || null,
        platform: job.platform,
        mode: result.mode || config.publishMode,
        operation: 'Execute Scheduled Post',
        method: 'POST',
        endpoint: '/scheduler/execute',
        httpStatus: 200,
        outcome: 'success',
        message: `Published scheduled post ${job.id} (media_id: ${result.publishedMediaId || 'n/a'})`,
      });

      return { outcome: 'published', publishedMediaId: result.publishedMediaId };
    } catch (err) {
      const nextRetryCount = job.retryCount + 1;
      const canRetry = isTransientPublishError(err) && job.retryCount < job.maxRetries;
      const nextRetryAt = canRetry
        ? new Date(Date.now() + retryBackoffMs * nextRetryCount).toISOString()
        : null;
      const nextStatus = canRetry ? 'pending' : 'failed';
      const safeMsg = err?.message || 'Scheduled post publishing failed.';

      scheduledPostRepo.markRetryOrFailed(job.id, {
        status: nextStatus,
        retryCount: nextRetryCount,
        nextRetryAt,
        errorMessage: safeMsg,
        historyId: err?.historyRecord?.id || null,
      });

      logService?.addLog({
        historyId: err?.historyRecord?.id || null,
        platform: job.platform,
        mode: config.publishMode,
        operation: 'Execute Scheduled Post',
        method: 'POST',
        endpoint: '/scheduler/execute',
        httpStatus: err?.statusCode || 500,
        outcome: 'error',
        message: canRetry
          ? `Scheduled post ${job.id} deferred for retry ${nextRetryCount}/${job.maxRetries} at ${nextRetryAt}: ${safeMsg}`
          : `Scheduled post ${job.id} marked failed: ${safeMsg}`,
      });

      return { outcome: canRetry ? 'retried' : 'failed', error: safeMsg };
    }
  }

  async function runOnce({ nowIso = new Date().toISOString() } = {}) {
    if (tickInProgress || !isDbOpen()) {
      return {
        skipped: true,
        scanned: 0,
        published: 0,
        retried: 0,
        failed: 0,
        expiredLocksRecovered: 0,
      };
    }

    tickInProgress = true;
    const stats = {
      skipped: false,
      scanned: 0,
      published: 0,
      retried: 0,
      failed: 0,
      expiredLocksRecovered: 0,
    };

    try {
      const lockTimeoutMs = Number(config.schedulerProcessingLockTimeoutMs ?? 300000);
      const parsedNowMs = Date.parse(nowIso);
      const effectiveNowMs = Number.isFinite(parsedNowMs) ? parsedNowMs : Date.now();
      const recoveredLocks =
        typeof scheduledPostRepo.recoverExpiredProcessingLocks === 'function'
          ? scheduledPostRepo.recoverExpiredProcessingLocks({
              maxAgeMs: lockTimeoutMs,
              nowMs: effectiveNowMs,
            })
          : 0;
      stats.expiredLocksRecovered = recoveredLocks;

      if (recoveredLocks > 0) {
        logService?.addLog({
          platform: 'system',
          mode: config.publishMode,
          operation: 'Scheduler Lock Timeout Recovery',
          method: 'POST',
          endpoint: '/scheduler/recover-locks',
          httpStatus: 200,
          outcome: 'error',
          message: `Recovered ${recoveredLocks} expired processing lock(s) older than ${lockTimeoutMs}ms.`,
        });
      }

      const dueJobs = scheduledPostRepo.listDuePosts({ nowIso });
      stats.scanned = dueJobs.length;

      for (const job of dueJobs) {
        if (!isDbOpen()) {
          break;
        }
        const res = await processJob(job);
        if (res.outcome === 'published') stats.published += 1;
        if (res.outcome === 'retried') stats.retried += 1;
        if (res.outcome === 'failed') stats.failed += 1;
      }

      return stats;
    } finally {
      tickInProgress = false;
    }
  }

  function start() {
    if (!isDbOpen()) {
      return { recoveredCount: 0 };
    }

    const recoveredCount = scheduledPostRepo.recoverStaleProcessingJobs();
    if (recoveredCount > 0) {
      logService?.addLog({
        platform: 'system',
        mode: config.publishMode,
        operation: 'Scheduler Recovery',
        method: 'POST',
        endpoint: '/scheduler/recover',
        httpStatus: 200,
        outcome: 'error',
        message: `Recovered ${recoveredCount} interrupted processing scheduled job(s) after server restart.`,
      });
    }

    const pollMs = Number(config.schedulerPollIntervalMs ?? 15000);
    if (pollMs > 0 && !timer) {
      timer = setInterval(() => {
        runOnce().catch(() => {});
      }, pollMs);
      timer.unref?.();
    }

    runOnce().catch(() => {});
    return { recoveredCount };
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    runOnce,
  };
}
