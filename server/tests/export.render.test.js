import { describe, expect, it } from 'vitest';
import { renderCsv } from '../src/services/export/render.csv.js';
import { renderMarkdown } from '../src/services/export/render.markdown.js';

// A report as buildScanReport returns it, written out by hand so the renderers can be tested alone.
function report(overrides = {}) {
  const base = {
    project: { name: 'Shop [prod]', description: null },
    scan: {
      id: 's1',
      status: 'completed',
      statusLabel: 'Completed',
      approximate: false,
      riskScore: 40,
      date: '2026-12-24T09:00:00.000Z',
      error: null,
      counts: {
        packages: 9,
        direct: 4,
        vulnerablePackages: 1,
        findings: 1,
        signals: 0,
        bySeverity: { critical: 1, high: 0, medium: 0, low: 0, unknown: 0 },
      },
      coverage: [
        { check: 'osv', label: 'Vulnerability database (OSV)', status: 'Checked', notChecked: [] },
      ],
      notChecked: [],
      warning: null,
    },
    findings: [
      {
        kind: 'vulnerability',
        signalKind: null,
        packageName: 'lodash',
        versions: ['4.17.15'],
        direct: true,
        dev: false,
        osvId: 'GHSA-35jh',
        severity: 'critical',
        malicious: false,
        score: 40,
        summary: 'Command injection',
        detail: null,
        fixedVersions: ['4.17.21'],
        references: [{ type: 'ADVISORY', url: 'https://github.com/advisories/GHSA-35jh' }],
        status: 'open',
        reopened: false,
        escalated: null,
      },
    ],
    fixAdvice: {
      disclaimer: 'Based on known advisories only. A suggested version is not guaranteed safe.',
      items: [
        {
          packageName: 'lodash',
          installed: ['4.17.15'],
          dependency: 'direct',
          action: 'upgrade',
          suggestedVersion: '4.17.21',
          command: 'npm install lodash@4.17.21',
          override: null,
          malicious: false,
          text: 'Upgrade to 4.17.21.',
        },
      ],
    },
  };
  return { ...base, ...overrides, scan: { ...base.scan, ...(overrides.scan ?? {}) } };
}

const partial = () =>
  report({
    scan: {
      status: 'partial',
      statusLabel: 'Incomplete',
      notChecked: [
        {
          check: 'Vulnerability database (OSV)',
          name: 'minimist',
          version: '1.2.5',
          reason: 'osv:timeout',
          text: 'The vulnerability database did not answer',
        },
      ],
      warning: {
        title: 'This scan is incomplete.',
        body: 'Some packages were not checked, so the findings and the risk score may be missing problems.',
        error: null,
      },
    },
  });

describe('renderMarkdown', () => {
  it('has no warning block for a completed scan', () => {
    const md = renderMarkdown(report());
    expect(md).not.toContain('> **Warning');
    expect(md.startsWith('# DepGuard scan report:')).toBe(true);
  });

  it('puts the incomplete warning and the not-checked list before the scan facts', () => {
    const md = renderMarkdown(partial());
    const warning = md.indexOf('> **Warning: This scan is incomplete.**');
    expect(warning).toBeGreaterThan(-1);
    expect(warning).toBeLessThan(md.indexOf('## Scan'));
    expect(md).toContain('minimist@1.2.5');
    expect(md).toContain('The vulnerability database did not answer');
  });

  it('says a failed scan could not check packages and that no result shows a package is safe', () => {
    const md = renderMarkdown(
      report({
        scan: {
          status: 'failed',
          statusLabel: 'Failed',
          riskScore: null,
          warning: {
            title: 'This scan could not check the packages.',
            body: 'No result from this scan says a package is safe. Run the scan again later.',
            error: 'Scan did not finish',
          },
        },
      }),
    );
    expect(md).toContain('This scan could not check the packages.');
    expect(md).toContain('No result from this scan says a package is safe.');
    expect(md).toContain('Risk score: not available');
  });

  it('escapes external text so it cannot become a link, heading or table cell', () => {
    const md = renderMarkdown(
      report({
        findings: [
          {
            ...report().findings[0],
            packageName: '[evil](http://evil.test)',
            summary: '# heading | injected\n- item',
          },
        ],
      }),
    );
    expect(md).not.toContain('[evil](http://evil.test)');
    expect(md).toContain('\\[evil\\]');
    expect(md).not.toContain('\n# heading');
    expect(md).toContain('\\# heading \\| injected');
  });

  it('keeps AI explanation data out of the document', () => {
    const md = renderMarkdown(
      report({ findings: [{ ...report().findings[0], explanation: 'AI SECRET TEXT' }] }),
    );
    expect(md).not.toContain('AI SECRET TEXT');
    expect(md).not.toMatch(/AI-generated/);
  });
});

describe('renderCsv', () => {
  it('has a header row and a scan row that carries the status', () => {
    const rows = renderCsv(partial()).trim().split('\r\n');
    expect(rows[0].startsWith('record_type,scan_status,scan_warning')).toBe(true);
    expect(rows[1]).toMatch(/^scan,partial,This scan is incomplete\./);
  });

  it('writes one row per not-checked package and per finding, each with the status', () => {
    const rows = renderCsv(partial()).trim().split('\r\n');
    const notChecked = rows.filter((r) => r.startsWith('not_checked,'));
    const findings = rows.filter((r) => r.startsWith('finding,'));
    expect(notChecked).toHaveLength(1);
    expect(findings).toHaveLength(1);
    for (const row of [...notChecked, ...findings]) {
      expect(row).toContain(',partial,');
    }
  });

  it('prefixes a formula-like cell so a spreadsheet will not run it', () => {
    const csv = renderCsv(
      report({
        findings: [{ ...report().findings[0], summary: '=HYPERLINK("http://evil.test","click")' }],
      }),
    );
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).not.toMatch(/,=HYPERLINK/);
  });

  it('keeps an advisory with a comma inside one quoted cell', () => {
    const csv = renderCsv(report({ findings: [{ ...report().findings[0], summary: 'one, two' }] }));
    expect(csv).toContain('"one, two"');
  });
});
