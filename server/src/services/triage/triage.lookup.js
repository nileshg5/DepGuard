import { Triage } from '../../models/triage.model.js';
import { effectiveFindingView } from './findingView.js';

// Triage records for the given fingerprints in one project, keyed by fingerprint.
export async function triagesByFingerprint(projectId, fingerprints) {
  const records = await Triage.find({
    project: projectId,
    fingerprint: { $in: [...new Set(fingerprints)] },
  });
  return new Map(records.map((record) => [record.fingerprint, record]));
}

export function viewFor(finding, triagesMap, scanCreatedAt) {
  return effectiveFindingView(finding, triagesMap.get(finding.fingerprint) ?? null, scanCreatedAt);
}
