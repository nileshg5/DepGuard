import { describe, expect, it } from 'vitest';
import { affectedRangesFor } from '../src/services/scan/osv.client.js';

const entry = (ranges, name = 'lodash') => ({ package: { ecosystem: 'npm', name }, ranges });
const semverRange = (events) => ({ type: 'SEMVER', events });

describe('affectedRangesFor', () => {
  it('turns introduced and fixed into a half-open interval', () => {
    expect(
      affectedRangesFor([entry([semverRange([{ introduced: '0' }, { fixed: '4.17.21' }])])]),
    ).toEqual([{ introduced: '0.0.0', end: '4.17.21', endInclusive: false }]);
  });

  it('keeps separate intervals for several release lines', () => {
    const result = affectedRangesFor([
      entry([
        semverRange([
          { introduced: '1.0.0' },
          { fixed: '1.2.5' },
          { introduced: '2.0.0' },
          { fixed: '2.1.0' },
        ]),
      ]),
    ]);
    expect(result).toEqual([
      { introduced: '1.0.0', end: '1.2.5', endInclusive: false },
      { introduced: '2.0.0', end: '2.1.0', endInclusive: false },
    ]);
  });

  it('leaves the interval open-ended when no fix is given', () => {
    expect(affectedRangesFor([entry([semverRange([{ introduced: '3.0.0' }])])])).toEqual([
      { introduced: '3.0.0', end: null, endInclusive: false },
    ]);
  });

  it('marks last_affected as an inclusive end', () => {
    expect(
      affectedRangesFor([
        entry([semverRange([{ introduced: '1.0.0' }, { last_affected: '1.4.9' }])]),
      ]),
    ).toEqual([{ introduced: '1.0.0', end: '1.4.9', endInclusive: true }]);
  });

  it('sorts events by version before walking them', () => {
    expect(
      affectedRangesFor([entry([semverRange([{ fixed: '2.0.0' }, { introduced: '1.0.0' }])])]),
    ).toEqual([{ introduced: '1.0.0', end: '2.0.0', endInclusive: false }]);
  });

  it('accepts ECOSYSTEM ranges that carry semver versions', () => {
    expect(
      affectedRangesFor([
        entry([{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1.0.1' }] }]),
      ]),
    ).toEqual([{ introduced: '0.0.0', end: '1.0.1', endInclusive: false }]);
  });

  it('returns null when a version is not valid semver', () => {
    expect(
      affectedRangesFor([entry([semverRange([{ introduced: '0' }, { fixed: 'soon' }])])]),
    ).toBeNull();
  });

  it('returns null when the advisory only lists exact versions and no range', () => {
    expect(
      affectedRangesFor([{ package: { ecosystem: 'npm', name: 'x' }, versions: ['1.0.0'] }]),
    ).toBeNull();
  });

  it('returns null when no affected entry describes a semver range', () => {
    expect(affectedRangesFor([])).toBeNull();
    expect(
      affectedRangesFor([entry([{ type: 'GIT', events: [{ introduced: 'abc' }] }])]),
    ).toBeNull();
  });
});
