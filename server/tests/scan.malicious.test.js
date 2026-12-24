import { describe, expect, it } from 'vitest';
import { scoreFinding } from '../src/services/scan/riskScore.js';
import { normalizeVulnerability } from '../src/services/scan/osv.client.js';

const maliciousRecord = (overrides = {}) => ({
  id: 'MAL-2025-181',
  summary: 'Malicious code in devopt',
  modified: '2025-06-01T00:00:00Z',
  affected: [
    {
      package: { ecosystem: 'npm', name: 'devopt' },
      ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }],
    },
  ],
  ...overrides,
});

describe('scoreFinding for malicious packages', () => {
  it('scores a direct malicious dev dependency at the full critical weight', () => {
    expect(scoreFinding({ severity: 'critical', direct: true, dev: true, malicious: true })).toBe(
      40,
    );
  });

  it('gives a transitive malicious package full weight too, with no reach reduction', () => {
    expect(scoreFinding({ severity: 'critical', direct: false, dev: true, malicious: true })).toBe(
      40,
    );
  });

  it('gives a non-dev transitive malicious package full weight', () => {
    expect(scoreFinding({ severity: 'critical', direct: false, dev: false, malicious: true })).toBe(
      40,
    );
  });

  it('still halves a dev-only vulnerability that is not malicious', () => {
    expect(scoreFinding({ severity: 'critical', direct: true, dev: true, malicious: false })).toBe(
      20,
    );
  });
});

describe('normalizeVulnerability for MAL- advisories', () => {
  it('marks a MAL- id as malicious and critical, whatever the other data says', () => {
    const record = maliciousRecord({
      severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N' }],
    });
    expect(normalizeVulnerability(record, { name: 'devopt' })).toMatchObject({
      osvId: 'MAL-2025-181',
      malicious: true,
      severity: 'critical',
      severitySource: 'malicious',
    });
  });

  it('marks a MAL- alias as malicious when the id is a GHSA id', () => {
    const record = maliciousRecord({ id: 'GHSA-aaaa-bbbb-cccc', aliases: ['MAL-2025-181'] });
    expect(normalizeVulnerability(record, { name: 'devopt' })).toMatchObject({
      malicious: true,
      severity: 'critical',
    });
  });

  it('gives a malicious advisory no fixed version when it states none', () => {
    const result = normalizeVulnerability(maliciousRecord(), { name: 'devopt' });
    expect(result.fixedVersions).toEqual([]);
  });

  it('keeps an explicit fixed version from a malicious advisory, and only that', () => {
    const record = maliciousRecord({
      affected: [
        {
          package: { ecosystem: 'npm', name: 'devopt' },
          ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.0.1' }] }],
        },
      ],
    });
    expect(normalizeVulnerability(record, { name: 'devopt' }).fixedVersions).toEqual(['1.0.1']);
  });

  it('does not treat an ordinary advisory as malicious, even if its summary says malware', () => {
    const record = {
      id: 'GHSA-zzzz-zzzz-zzzz',
      summary: 'Possible malware in an old release',
      severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
      affected: [],
    };
    expect(normalizeVulnerability(record, { name: 'x' })).toMatchObject({
      malicious: false,
      severity: 'critical',
      severitySource: 'cvss3',
    });
  });
});
