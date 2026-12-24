// Effective status of a finding in one scan, from its triage record and the scan's time.
// The stored triage status is kept as the user set it; this view is what the API shows.

const SEVERITY_RANK = { critical: 5, high: 4, medium: 3, low: 2, unknown: 1 };

const rank = (severity) => SEVERITY_RANK[severity] ?? 0;

// triage: a Triage document or plain object, or null when nobody has triaged the finding.
export function effectiveFindingView(finding, triage, scanCreatedAt) {
  const base = {
    status: 'open',
    reopened: false,
    escalated: null,
    triage: triage
      ? {
          status: triage.status,
          reason: triage.reason ?? null,
          note: triage.note ?? null,
          updatedAt: triage.updatedAt ?? null,
        }
      : null,
  };

  if (!triage || triage.status === 'open') return base;

  if (triage.status === 'fixed') {
    // A scan that started after the fix still lists the finding, so it is back.
    if (triage.fixedAt && scanCreatedAt > triage.fixedAt) {
      return { ...base, status: 'open', reopened: true };
    }
    return { ...base, status: 'fixed' };
  }

  // ignored: stays ignored, but flags when it has become worse since the decision.
  let escalated = null;
  if (finding.malicious && !triage.maliciousAtDecision) {
    escalated = 'became-malicious';
  } else if (rank(finding.severity) > rank(triage.severityAtDecision)) {
    escalated = 'severity-rose';
  }
  return { ...base, status: 'ignored', escalated };
}
