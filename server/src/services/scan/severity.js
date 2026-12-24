// CVSS v3.x base score (FIRST CVSS v3.1 specification, section 7.1) and severity banding.

const METRICS = {
  AV: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 },
  AC: { L: 0.77, H: 0.44 },
  UI: { N: 0.85, R: 0.62 },
  CIA: { H: 0.56, L: 0.22, N: 0 },
  PR_UNCHANGED: { N: 0.85, L: 0.62, H: 0.27 },
  PR_CHANGED: { N: 0.85, L: 0.68, H: 0.5 },
};

// Spec Appendix A: integer-based Roundup, avoids floating point error.
function roundUp(value) {
  const scaled = Math.round(value * 100000);
  if (scaled % 10000 === 0) return scaled / 100000;
  return (Math.floor(scaled / 10000) + 1) / 10;
}

function parseVector(vector) {
  if (typeof vector !== 'string') return null;
  const parts = vector.split('/');
  if (!/^CVSS:3\.[01]$/.test(parts[0])) return null;
  const metrics = {};
  for (const part of parts.slice(1)) {
    const [key, value] = part.split(':');
    metrics[key] = value;
  }
  const required = ['AV', 'AC', 'PR', 'UI', 'S', 'C', 'I', 'A'];
  if (!required.every((key) => metrics[key] !== undefined)) return null;
  return metrics;
}

export function cvss3BaseScore(vector) {
  const m = parseVector(vector);
  if (!m) return null;
  const changed = m.S === 'C';
  if (!['U', 'C'].includes(m.S)) return null;

  const av = METRICS.AV[m.AV];
  const ac = METRICS.AC[m.AC];
  const ui = METRICS.UI[m.UI];
  const pr = (changed ? METRICS.PR_CHANGED : METRICS.PR_UNCHANGED)[m.PR];
  const c = METRICS.CIA[m.C];
  const i = METRICS.CIA[m.I];
  const a = METRICS.CIA[m.A];
  if ([av, ac, ui, pr, c, i, a].some((value) => value === undefined)) return null;

  const iss = 1 - (1 - c) * (1 - i) * (1 - a);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss;
  const exploitability = 8.22 * av * ac * pr * ui;
  if (impact <= 0) return 0;

  return changed
    ? roundUp(Math.min(1.08 * (impact + exploitability), 10))
    : roundUp(Math.min(impact + exploitability, 10));
}

export function bandFromScore(score) {
  if (score >= 9.0) return 'critical';
  if (score >= 7.0) return 'high';
  if (score >= 4.0) return 'medium';
  return 'low';
}

// OSV database labels (for example GitHub advisories use MODERATE).
const DATABASE_LABELS = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MODERATE: 'medium',
  MEDIUM: 'medium',
  LOW: 'low',
};

export function severityFromDatabase(label) {
  if (typeof label !== 'string') return null;
  return DATABASE_LABELS[label.toUpperCase()] ?? null;
}

// Returns { severity, severitySource }. CVSS v3 wins; a database label is the fallback.
export function resolveSeverity({ severityEntries = [], databaseLabel = null }) {
  const cvss3 = severityEntries.find((entry) => entry?.type === 'CVSS_V3');
  const score = cvss3 ? cvss3BaseScore(cvss3.score) : null;
  if (score !== null) return { severity: bandFromScore(score), severitySource: 'cvss3' };

  const fromDatabase = severityFromDatabase(databaseLabel);
  if (fromDatabase) return { severity: fromDatabase, severitySource: 'database' };

  return { severity: 'unknown', severitySource: 'unknown' };
}
