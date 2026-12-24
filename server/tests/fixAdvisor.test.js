import { describe, expect, it } from 'vitest';
import { adviseFix, FIX_DISCLAIMER } from '../src/services/scan/fixAdvisor.js';
import { parentNameFrom } from '../src/services/scan/fix.service.js';

// An advisory affecting [introduced, fixed) and fixed at `fixed`.
const advisory = (fixed, introduced = '0.0.0', extra = {}) => ({
  osvId: `GHSA-${fixed}`,
  fixedVersions: [fixed],
  affectedRanges: [{ introduced, end: fixed, endInclusive: false }],
  malicious: false,
  ...extra,
});

const direct = (version) => ({ version, direct: true, parent: null });
const transitive = (version, parent = null) => ({ version, direct: false, parent });

describe('adviseFix', () => {
  it('suggests the lowest fix that every advisory agrees is safe, with a direct install command', () => {
    // 4.17.19 is still inside the second advisory's range, so the first safe fix is 4.17.21.
    const result = adviseFix({
      packageName: 'lodash',
      findings: [advisory('4.17.19'), advisory('4.17.21')],
      installs: [direct('4.17.15')],
    });
    expect(result).toMatchObject({
      action: 'upgrade',
      dependency: 'direct',
      suggestedVersion: '4.17.21',
      majorChange: false,
      command: 'npm install lodash@4.17.21',
      override: null,
    });
  });

  it('keeps to the same major when a safe fix exists there', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [advisory('2.5.0', '1.0.0')],
      installs: [direct('2.0.0')],
    });
    expect(result).toMatchObject({ suggestedVersion: '2.5.0', majorChange: false });
  });

  it('flags a major upgrade when the only safe fix is in a newer major', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [advisory('3.0.0')],
      installs: [direct('2.1.0')],
    });
    expect(result).toMatchObject({
      suggestedVersion: '3.0.0',
      majorChange: true,
      command: 'npm install pkg@3.0.0',
    });
  });

  it('never suggests a version inside another advisory affected interval', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [
        advisory('1.2.0'),
        {
          osvId: 'GHSA-second',
          fixedVersions: ['1.1.0'],
          affectedRanges: [{ introduced: '1.0.0', end: '1.1.0', endInclusive: false }],
          malicious: false,
        },
      ],
      installs: [direct('0.9.0')],
    });
    // 1.1.0 is a fix for one advisory but still inside the first advisory's range (below 1.2.0).
    expect(result.suggestedVersion).toBe('1.2.0');
  });

  it('treats the end of an inclusive range as affected', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [
        {
          osvId: 'GHSA-incl',
          fixedVersions: ['2.0.0', '2.0.1'],
          affectedRanges: [{ introduced: '1.0.0', end: '2.0.0', endInclusive: true }],
          malicious: false,
        },
      ],
      installs: [direct('1.0.0')],
    });
    expect(result.suggestedVersion).toBe('2.0.1');
  });

  it('gives no suggestion when the affected ranges are unknown', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [
        { osvId: 'GHSA-x', fixedVersions: ['2.0.0'], affectedRanges: null, malicious: false },
      ],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({ action: 'none', suggestedVersion: null, command: null });
    expect(result.reason).toBe('unverifiable-ranges');
  });

  it('gives no suggestion when the advisory names no fix', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [
        {
          osvId: 'GHSA-y',
          fixedVersions: [],
          affectedRanges: [{ introduced: '0.0.0', end: null, endInclusive: false }],
          malicious: false,
        },
      ],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({ action: 'none', reason: 'no-fixed-version' });
  });

  it('says no safe version exists when every fix is still affected', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [
        advisory('1.5.0'),
        {
          osvId: 'GHSA-wide',
          fixedVersions: ['1.5.0'],
          affectedRanges: [{ introduced: '0.0.0', end: null, endInclusive: false }],
          malicious: false,
        },
      ],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({ action: 'none', reason: 'no-safe-version' });
  });

  it('uses an override with needsTesting for a transitive dependency and records its parent', () => {
    const result = adviseFix({
      packageName: 'minimist',
      findings: [advisory('1.2.6')],
      installs: [transitive('1.2.5', 'mkdirp')],
    });
    expect(result).toMatchObject({
      action: 'upgrade',
      dependency: 'transitive',
      parent: 'mkdirp',
      command: null,
      override: { name: 'minimist', version: '1.2.6', needsTesting: true },
    });
  });

  it('advises removal of a malicious package when no safe fix is stated', () => {
    const result = adviseFix({
      packageName: 'devopt',
      findings: [
        {
          osvId: 'MAL-2025-181',
          fixedVersions: [],
          affectedRanges: [{ introduced: '0.0.0', end: null, endInclusive: false }],
          malicious: true,
        },
      ],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({
      action: 'remove',
      malicious: true,
      command: 'npm uninstall devopt',
      reason: 'malicious-no-safe-version',
    });
  });

  it('does not suggest a fix for a malicious package whose ranges are unknown', () => {
    const result = adviseFix({
      packageName: 'devopt',
      findings: [
        { osvId: 'MAL-x', fixedVersions: ['1.0.1'], affectedRanges: null, malicious: true },
      ],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({ action: 'remove', suggestedVersion: null });
  });

  it('refuses a package name that is not valid, so no command is built from it', () => {
    const result = adviseFix({
      packageName: 'evil; rm -rf /',
      findings: [advisory('2.0.0')],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({ action: 'none', reason: 'invalid-name', command: null });
  });

  it('refuses an installed version that is not valid semver', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [advisory('2.0.0')],
      installs: [direct('latest')],
    });
    expect(result).toMatchObject({ action: 'none', reason: 'invalid-version' });
  });

  it('never suggests a fix that is not newer than what is installed', () => {
    const result = adviseFix({
      packageName: 'pkg',
      findings: [advisory('1.0.0')],
      installs: [direct('1.0.0')],
    });
    expect(result).toMatchObject({ action: 'none', suggestedVersion: null });
  });

  it('exports the disclaimer the endpoint returns', () => {
    expect(FIX_DISCLAIMER).toBe(
      'Based on known advisories only. A suggested version is not guaranteed safe.',
    );
  });
});

describe('adviseFix with unread advisories', () => {
  it('gives no version when an advisory for the package could not be read', () => {
    const result = adviseFix({
      packageName: 'lodash',
      findings: [advisory('4.17.19')],
      installs: [direct('4.17.15')],
      unreadAdvisories: true,
    });
    expect(result).toMatchObject({
      action: 'none',
      suggestedVersion: null,
      command: null,
      override: null,
      incomplete: true,
      reason: 'advisories-not-read',
    });
  });

  it('keeps removal for a malicious package even when some advisories were not read', () => {
    const result = adviseFix({
      packageName: 'devopt',
      findings: [
        {
          osvId: 'MAL-2025-181',
          fixedVersions: ['1.0.1'],
          affectedRanges: [{ introduced: '0.0.0', end: null, endInclusive: false }],
          malicious: true,
        },
      ],
      installs: [direct('1.0.0')],
      unreadAdvisories: true,
    });
    expect(result).toMatchObject({
      action: 'remove',
      suggestedVersion: null,
      command: 'npm uninstall devopt',
      incomplete: true,
    });
  });

  it('is complete when every advisory was read', () => {
    const result = adviseFix({
      packageName: 'lodash',
      findings: [advisory('4.17.21')],
      installs: [direct('4.17.15')],
    });
    expect(result).toMatchObject({ incomplete: false, suggestedVersion: '4.17.21' });
  });
});

describe('parentNameFrom', () => {
  it('reads the parent from a nested install location', () => {
    expect(parentNameFrom('node_modules/a/node_modules/b')).toBe('a');
    expect(parentNameFrom('node_modules/@scope/a/node_modules/b')).toBe('@scope/a');
  });

  it('has no parent for a top-level install or no location', () => {
    expect(parentNameFrom('node_modules/b')).toBeNull();
    expect(parentNameFrom(null)).toBeNull();
  });
});
