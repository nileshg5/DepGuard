import { csvCell } from './safe.js';

// One table for everything. record_type says what a row is, and every row repeats the scan status,
// so a spreadsheet user cannot miss an incomplete scan.
export const CSV_COLUMNS = [
  'record_type',
  'scan_status',
  'scan_warning',
  'project',
  'scan_date',
  'risk_score',
  'package',
  'version',
  'direct',
  'dev',
  'check',
  'severity',
  'malicious',
  'advisory',
  'triage_status',
  'score',
  'fixed_versions',
  'detail',
];

const yesNo = (value) => (value ? 'yes' : 'no');

function line(values) {
  return CSV_COLUMNS.map((column) => csvCell(values[column] ?? '')).join(',');
}

export function renderCsv(report) {
  const { project, scan, findings, fixAdvice } = report;
  const common = {
    scan_status: scan.status,
    scan_warning: scan.warning ? scan.warning.title : '',
    project: project.name,
    scan_date: scan.date,
    risk_score: scan.riskScore ?? 'not available',
  };
  const rows = [CSV_COLUMNS.join(',')];

  const counts = scan.counts;
  rows.push(
    line({
      ...common,
      record_type: 'scan',
      detail: [
        `packages checked: ${counts.packages}`,
        `direct: ${counts.direct}`,
        `vulnerable packages: ${counts.vulnerablePackages}`,
        `approximate: ${yesNo(scan.approximate)}`,
        scan.error ? `error: ${scan.error}` : null,
      ]
        .filter(Boolean)
        .join('; '),
    }),
  );

  for (const gap of scan.notChecked) {
    rows.push(
      line({
        ...common,
        record_type: 'not_checked',
        package: gap.name,
        version: gap.version,
        check: gap.check,
        detail: gap.text,
      }),
    );
  }

  for (const finding of findings) {
    const isVulnerability = finding.kind === 'vulnerability';
    rows.push(
      line({
        ...common,
        record_type: 'finding',
        package: finding.packageName,
        version: finding.versions.join(' '),
        direct: yesNo(finding.direct),
        dev: yesNo(finding.dev),
        severity: isVulnerability ? finding.severity : 'npm signal',
        malicious: yesNo(finding.malicious),
        advisory: isVulnerability ? finding.osvId : finding.signalKind,
        triage_status: [
          finding.status,
          finding.reopened ? 'reopened' : null,
          finding.escalated ? 'changed since ignored' : null,
        ]
          .filter(Boolean)
          .join(', '),
        score: finding.score,
        fixed_versions: finding.fixedVersions.join(' '),
        detail: finding.summary ?? finding.detail ?? '',
      }),
    );
  }

  for (const item of fixAdvice.items) {
    const extra = [
      item.command ? `command: ${item.command}` : null,
      item.override ? `override: "${item.override.name}": "${item.override.version}"` : null,
    ]
      .filter(Boolean)
      .join('; ');
    rows.push(
      line({
        ...common,
        record_type: 'fix_advice',
        package: item.packageName,
        version: item.installed.join(' '),
        fixed_versions: item.suggestedVersion ?? '',
        detail: [item.text, extra].filter(Boolean).join(' '),
      }),
    );
  }

  return `${rows.join('\r\n')}\r\n`;
}
