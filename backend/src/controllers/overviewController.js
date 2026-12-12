/**
 * Creates controller handler for the SaaS Overview dashboard summary.
 */
export function createOverviewController({
  config,
  accountService,
  historyService,
  providerRegistry,
  scheduledPostRepo = null,
}) {
  function getOverview(req, res) {
    const workspaceId = req.adminSession.workspaceId;
    const accounts = accountService.listAccounts({ workspaceId });
    const recentHistory = historyService.listHistory({ workspaceId, limit: 8, offset: 0 });
    const scheduledStats = scheduledPostRepo
      ? scheduledPostRepo.getStatusSummary(workspaceId)
      : { pending: 0, processing: 0, published: 0, failed: 0, cancelled: 0 };

    const byPlatform = {};
    let active = 0;
    let attentionNeeded = 0;

    for (const acc of accounts) {
      byPlatform[acc.platform] = (byPlatform[acc.platform] || 0) + 1;
      if (acc.status === 'active') {
        active += 1;
      } else if (acc.status === 'expired' || acc.status === 'error') {
        attentionNeeded += 1;
      }
    }

    res.status(200).json({
      success: true,
      data: {
        mode: config.publishMode,
        metaOauthEnabled: Boolean(config.metaOauthEnabled),
        accountStats: {
          total: accounts.length,
          active,
          attentionNeeded,
          byPlatform,
        },
        scheduledStats,
        recentHistory,
        providers: providerRegistry.listMetadata(),
      },
    });
  }

  return { getOverview };
}
