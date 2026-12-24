import { describe, expect, it } from 'vitest';
import {
  bandFromScore,
  cvss3BaseScore,
  resolveSeverity,
  severityFromDatabase,
} from '../src/services/scan/severity.js';
import { scoreFinding, scoreScan } from '../src/services/scan/riskScore.js';

describe('cvss3BaseScore', () => {
  // Published CVSS v3.1 vectors and their base scores.
  it.each([
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H', 9.8],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N', 7.5],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H', 10.0],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:L/I:L/A:N', 5.4],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N', 0],
  ])('scores %s as %s', (vector, expected) => {
    expect(cvss3BaseScore(vector)).toBe(expected);
  });

  it('accepts CVSS:3.0 vectors', () => {
    expect(cvss3BaseScore('CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H')).toBe(9.8);
  });

  it.each([
    ['not a vector', null],
    ['CVSS:4.0/AV:N/AC:L/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N', null],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H', null],
    ['CVSS:3.1/AV:X/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H', null],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:Q/C:H/I:H/A:H', null],
    [undefined, null],
  ])('returns null for %s', (vector, expected) => {
    expect(cvss3BaseScore(vector)).toBe(expected);
  });
});

describe('bandFromScore', () => {
  it.each([
    [10, 'critical'],
    [9.0, 'critical'],
    [8.9, 'high'],
    [7.0, 'high'],
    [6.9, 'medium'],
    [4.0, 'medium'],
    [3.9, 'low'],
    [0, 'low'],
  ])('bands %s as %s', (score, expected) => {
    expect(bandFromScore(score)).toBe(expected);
  });
});

describe('severityFromDatabase', () => {
  it.each([
    ['CRITICAL', 'critical'],
    ['high', 'high'],
    ['MODERATE', 'medium'],
    ['LOW', 'low'],
    ['SOMETHING', null],
    [undefined, null],
  ])('maps %s to %s', (label, expected) => {
    expect(severityFromDatabase(label)).toBe(expected);
  });
});

describe('resolveSeverity', () => {
  it('prefers CVSS v3 over the database label', () => {
    const result = resolveSeverity({
      severityEntries: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
      databaseLabel: 'LOW',
    });
    expect(result).toEqual({ severity: 'critical', severitySource: 'cvss3' });
  });

  it('falls back to the database label when there is no CVSS v3 entry', () => {
    const result = resolveSeverity({
      severityEntries: [{ type: 'CVSS_V4', score: 'CVSS:4.0/AV:N/AC:L' }],
      databaseLabel: 'MODERATE',
    });
    expect(result).toEqual({ severity: 'medium', severitySource: 'database' });
  });

  it('is unknown when neither source is usable', () => {
    expect(resolveSeverity({ severityEntries: [{ type: 'CVSS_V3', score: 'bad' }] })).toEqual({
      severity: 'unknown',
      severitySource: 'unknown',
    });
  });
});

describe('scoreFinding', () => {
  it('adds the severity weight for a direct runtime vulnerability', () => {
    expect(scoreFinding({ severity: 'high', direct: true, dev: false })).toBe(25);
  });

  it('halves a transitive finding and a dev-only finding', () => {
    expect(scoreFinding({ severity: 'high', direct: false, dev: false })).toBe(12.5);
    expect(scoreFinding({ severity: 'high', direct: true, dev: true })).toBe(12.5);
    expect(scoreFinding({ severity: 'high', direct: false, dev: true })).toBe(6.25);
  });

  it('scores signal findings by signal weight only', () => {
    expect(
      scoreFinding({ severity: null, signalKind: 'deprecated', direct: true, dev: false }),
    ).toBe(15);
  });

  it('adds severity and signal weights together', () => {
    expect(
      scoreFinding({ severity: 'critical', signalKind: 'new-release', direct: true, dev: false }),
    ).toBe(50);
  });

  it('sums severity and signal weights for a critical package with a deprecated release', () => {
    expect(
      scoreFinding({ severity: 'critical', signalKind: 'deprecated', direct: true, dev: false }),
    ).toBe(55);
  });

  it('scores an unknown severity with the unknown weight', () => {
    expect(scoreFinding({ severity: 'unknown', direct: true, dev: false })).toBe(5);
  });
});

describe('scoreScan', () => {
  it('sums finding scores', () => {
    expect(scoreScan([25, 10, 3.5])).toBe(38.5);
  });

  it('is zero for a scan with no findings', () => {
    expect(scoreScan([])).toBe(0);
  });

  it('caps the scan at 100', () => {
    expect(scoreScan([40, 40, 40])).toBe(100);
  });
});
