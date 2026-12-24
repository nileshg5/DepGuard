import semver from 'semver';
import { isValidExactVersion, isValidPackageName } from '../parsers/names.js';

export const FIX_DISCLAIMER =
  'Based on known advisories only. A suggested version is not guaranteed safe.';

const major = (version) => semver.major(version);

// True when the version falls inside one affected interval: [introduced, end) or [.., end].
function inRange(version, range) {
  if (semver.lt(version, range.introduced)) return false;
  if (range.end === null) return true;
  return range.endInclusive ? semver.lte(version, range.end) : semver.lt(version, range.end);
}

const unique = (values) => [...new Set(values)];

// Advice for one package, from its vulnerability findings in one scan.
//   findings: [{ osvId, fixedVersions, affectedRanges, malicious }] for this package
//   installs: [{ version, direct, parent }] where the package is installed, from the upload
//   unreadAdvisories: true when the scan could not read every advisory for this package
// Returns a plain object; nothing here is a command to run without the user reading it.
export function adviseFix({ packageName, findings, installs, unreadAdvisories = false }) {
  const base = {
    packageName,
    installed: [],
    dependency: 'transitive',
    action: 'none',
    suggestedVersion: null,
    majorChange: false,
    command: null,
    override: null,
    parent: null,
    malicious: findings.some((f) => f.malicious),
    advisories: unique(findings.map((f) => f.osvId).filter(Boolean)),
    incomplete: unreadAdvisories,
    reason: null,
  };

  if (!isValidPackageName(packageName)) return { ...base, reason: 'invalid-name' };

  const installed = unique(installs.map((i) => i.version)).filter(isValidExactVersion);
  if (installed.length === 0) return { ...base, reason: 'invalid-version' };
  const highest = installed.reduce((a, b) => (semver.gt(a, b) ? a : b));
  const direct = installs.some((i) => i.direct);
  const parents = unique(installs.map((i) => i.parent).filter(Boolean));
  const parent = parents.length === 1 ? parents[0] : null;
  const withDetails = {
    ...base,
    installed,
    dependency: direct ? 'direct' : 'transitive',
    parent,
  };

  const malicious = withDetails.malicious;
  const removal = (reason) => ({
    ...withDetails,
    action: 'remove',
    command: direct ? `npm uninstall ${packageName}` : null,
    reason,
  });

  // A malicious package is already known to be bad, so removal stands even with unread advisories.
  // Otherwise an unread advisory could name a different fix, so no version is suggested.
  if (unreadAdvisories) {
    return malicious
      ? removal('malicious-advisories-incomplete')
      : { ...withDetails, reason: 'advisories-not-read' };
  }

  const unverifiable = findings.some((f) => !f.affectedRanges?.length);
  const fixes = unique(findings.flatMap((f) => f.fixedVersions ?? []))
    .filter((v) => isValidExactVersion(v) && semver.gt(v, highest))
    .sort(semver.compare);

  // Without the affected intervals we cannot tell which fixed versions are safe.
  if (unverifiable && !malicious) return { ...withDetails, reason: 'unverifiable-ranges' };

  // With unknown ranges, no fixed version can be shown to be safe.
  const safe = unverifiable
    ? []
    : fixes.filter((v) => !findings.some((f) => f.affectedRanges.some((r) => inRange(v, r))));
  const pick = safe.find((v) => major(v) === major(highest)) ?? safe[0] ?? null;

  if (malicious && !pick) return removal('malicious-no-safe-version');

  if (!pick) {
    return {
      ...withDetails,
      reason: fixes.length === 0 ? 'no-fixed-version' : 'no-safe-version',
    };
  }

  const majorChange = major(pick) !== major(highest);
  const upgraded = {
    ...withDetails,
    action: 'upgrade',
    suggestedVersion: pick,
    majorChange,
    reason: malicious ? 'malicious-with-stated-fix' : null,
  };
  if (direct) {
    return { ...upgraded, command: `npm install ${packageName}@${pick}` };
  }
  return {
    ...upgraded,
    override: { name: packageName, version: pick, needsTesting: true },
  };
}
