import { describe, expect, it } from 'vitest';
import { effectiveFindingView } from '../src/services/triage/findingView.js';

const SCAN_BEFORE_FIX = new Date('2026-01-01T00:00:00Z');
const FIXED_AT = new Date('2026-01-02T00:00:00Z');
const SCAN_AFTER_FIX = new Date('2026-01-03T00:00:00Z');

const finding = (overrides = {}) => ({
  severity: 'high',
  malicious: false,
  ...overrides,
});

const triage = (overrides = {}) => ({
  status: 'ignored',
  reason: 'Accepted risk',
  note: null,
  fixedAt: null,
  severityAtDecision: 'high',
  maliciousAtDecision: false,
  updatedAt: FIXED_AT,
  ...overrides,
});

describe('effectiveFindingView', () => {
  it('is open with no triage record', () => {
    expect(effectiveFindingView(finding(), null, SCAN_BEFORE_FIX)).toEqual({
      status: 'open',
      reopened: false,
      escalated: null,
      triage: null,
    });
  });

  it('is open when triage was reset to open', () => {
    const view = effectiveFindingView(finding(), triage({ status: 'open' }), SCAN_AFTER_FIX);
    expect(view).toMatchObject({ status: 'open', reopened: false, escalated: null });
  });

  it('is fixed in a scan that started before the fix', () => {
    const view = effectiveFindingView(
      finding(),
      triage({ status: 'fixed', fixedAt: FIXED_AT }),
      SCAN_BEFORE_FIX,
    );
    expect(view).toMatchObject({ status: 'fixed', reopened: false });
  });

  it('is reopened in a scan that started after the fix', () => {
    const view = effectiveFindingView(
      finding(),
      triage({ status: 'fixed', fixedAt: FIXED_AT }),
      SCAN_AFTER_FIX,
    );
    expect(view).toMatchObject({ status: 'open', reopened: true });
  });

  it('stays ignored with no escalation when nothing changed', () => {
    expect(effectiveFindingView(finding(), triage(), SCAN_AFTER_FIX)).toMatchObject({
      status: 'ignored',
      escalated: null,
    });
  });

  it('flags severity-rose when the severity is higher than at the decision', () => {
    const view = effectiveFindingView(
      finding({ severity: 'critical' }),
      triage({ severityAtDecision: 'high' }),
      SCAN_AFTER_FIX,
    );
    expect(view).toMatchObject({ status: 'ignored', escalated: 'severity-rose' });
  });

  it('does not flag a severity that went down', () => {
    const view = effectiveFindingView(
      finding({ severity: 'low' }),
      triage({ severityAtDecision: 'high' }),
      SCAN_AFTER_FIX,
    );
    expect(view.escalated).toBeNull();
  });

  it('flags became-malicious, and prefers it over severity-rose', () => {
    const view = effectiveFindingView(
      finding({ severity: 'critical', malicious: true }),
      triage({ severityAtDecision: 'high', maliciousAtDecision: false }),
      SCAN_AFTER_FIX,
    );
    expect(view.escalated).toBe('became-malicious');
  });

  it('does not flag malicious when it was already malicious at the decision', () => {
    const view = effectiveFindingView(
      finding({ severity: 'critical', malicious: true }),
      triage({ severityAtDecision: 'critical', maliciousAtDecision: true }),
      SCAN_AFTER_FIX,
    );
    expect(view.escalated).toBeNull();
  });
});
