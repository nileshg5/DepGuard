import { Finding } from '../../models/finding.model.js';
import { Upload } from '../../models/upload.model.js';
import { getScan } from './scan.service.js';
import { adviseFix, FIX_DISCLAIMER } from './fixAdvisor.js';

// The package that a nested install sits under: node_modules/a/node_modules/b -> a.
// Top-level installs (node_modules/b) have no parent.
export function parentNameFrom(location) {
  if (!location) return null;
  const cut = location.lastIndexOf('/node_modules/');
  if (cut === -1) return null;
  const parentLocation = location.slice(0, cut);
  return parentLocation.slice(parentLocation.lastIndexOf('node_modules/') + 'node_modules/'.length);
}

export async function getFixAdvice(ownerId, projectId, scanId) {
  const scan = await getScan(ownerId, projectId, scanId);
  const [findings, upload] = await Promise.all([
    Finding.find({ scan: scan.id, owner: ownerId, project: projectId, kind: 'vulnerability' }).sort(
      { score: -1, _id: -1 },
    ),
    Upload.findOne({ _id: scan.upload, owner: ownerId, project: projectId }).lean(),
  ]);

  const byPackage = new Map();
  for (const finding of findings) {
    if (!byPackage.has(finding.packageName)) byPackage.set(finding.packageName, []);
    byPackage.get(finding.packageName).push(finding);
  }

  // Packages where OSV could not return every advisory (batch or detail failure). Matched by name:
  // an unread advisory for any version of the package means its advice may be missing a fix.
  const osvCoverage = scan.coverage?.find((c) => c.check === 'osv');
  const unreadNames = new Set((osvCoverage?.notChecked ?? []).map((gap) => gap.name));

  const items = [...byPackage].map(([packageName, packageFindings]) => {
    const wanted = new Set(packageFindings.flatMap((f) => f.versions));
    const installs = (upload?.dependencies ?? [])
      .filter((dep) => dep.name === packageName && wanted.has(dep.version))
      .map((dep) => ({
        version: dep.version,
        direct: dep.direct,
        parent: parentNameFrom(dep.location),
      }));
    // Upload without a matching dependency (for example a package.json-only upload).
    if (installs.length === 0) {
      for (const finding of packageFindings) {
        for (const version of finding.versions) {
          installs.push({ version, direct: finding.direct, parent: null });
        }
      }
    }
    return adviseFix({
      packageName,
      findings: packageFindings.map((f) => ({
        osvId: f.osvId,
        fixedVersions: f.fixedVersions,
        affectedRanges: f.affectedRanges?.length
          ? f.affectedRanges.map((r) => ({
              introduced: r.introduced,
              end: r.end ?? null,
              endInclusive: Boolean(r.endInclusive),
            }))
          : null,
        malicious: f.malicious,
      })),
      installs,
      unreadAdvisories: unreadNames.has(packageName),
    });
  });

  return { scanId: scan.id, disclaimer: FIX_DISCLAIMER, items };
}
