import { scanConfig } from '../../config/scan.config.js';

const { score: weights } = scanConfig;

// Per finding: (severity weight + signal weight) x direct/transitive x dev, capped at maxScore.
// A malicious package gets full weight: no reach or dev reduction. Its install scripts run on developer machines.
export function scoreFinding({ severity, signalKind = null, direct, dev, malicious = false }) {
  // Signal findings have no advisory severity, so only their signal weight applies.
  const severityWeight = severity ? (weights.severity[severity] ?? weights.severity.unknown) : 0;
  const base = severityWeight + (signalKind ? (weights.signal[signalKind] ?? 0) : 0);
  if (malicious) return Math.min(weights.maxScore, round(base));
  const reach = direct ? weights.directMultiplier : weights.transitiveMultiplier;
  const devFactor = dev ? weights.devMultiplier : 1;
  return Math.min(weights.maxScore, round(base * reach * devFactor));
}

// Per scan: sum of finding scores, capped at maxScore.
export function scoreScan(findingScores) {
  const total = findingScores.reduce((sum, value) => sum + value, 0);
  return Math.min(weights.maxScore, round(total));
}

function round(value) {
  return Math.round(value * 100) / 100;
}
