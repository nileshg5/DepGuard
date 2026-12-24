// Every threshold and limit used by the scan engine. Change values here, not in the services.
export const scanConfig = {
  osv: {
    baseUrl: 'https://api.osv.dev/v1',
    batchSize: 100,
    maxPageRounds: 5,
    detailConcurrency: 5,
    // Advisory records can be large and slow under load, so they get a longer timeout than the
    // batch request. Retries wait detailBackoffMs, then double the wait each time.
    detailTimeoutMs: 20_000,
    detailRetries: 2,
    detailBackoffMs: 1_000,
  },
  npm: {
    registryUrl: 'https://registry.npmjs.org',
    downloadsUrl: 'https://api.npmjs.org/downloads/point/last-week',
    concurrency: 4,
    maxLookups: 200,
    recentReleaseDays: 30,
    lowWeeklyDownloads: 1000,
  },
  http: {
    timeoutMs: 10_000,
    retries: 2,
    backoffMs: 500,
    maxBodyBytes: 15 * 1024 * 1024,
  },
  score: {
    severity: { critical: 40, high: 25, medium: 10, low: 3, unknown: 5 },
    signal: { 'new-release': 10, 'low-downloads': 10, deprecated: 15, 'unknown-package': 5 },
    directMultiplier: 1,
    transitiveMultiplier: 0.5,
    devMultiplier: 0.5,
    maxScore: 100,
  },
};
