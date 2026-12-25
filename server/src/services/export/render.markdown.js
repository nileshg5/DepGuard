import { mdText, safeHttpUrl } from './safe.js';

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'unknown'];
const yesNo = (value) => (value ? 'yes' : 'no');
const capitalise = (value) => value.charAt(0).toUpperCase() + value.slice(1);

// Inline code. Backticks would end the span, so they are replaced.
const code = (value) => `\`${String(value ?? '').replace(/`/g, "'")}\``;

function findingStatusText(finding) {
  const parts = [capitalise(finding.status)];
  if (finding.reopened) parts.push('reopened');
  if (finding.escalated) parts.push('changed since ignored');
  return parts.join(', ');
}

function severityCell(finding) {
  if (finding.malicious) return 'Malicious (remove)';
  if (finding.kind !== 'vulnerability') return 'npm signal';
  return capitalise(finding.severity ?? 'unknown');
}

function warningBlock(scan) {
  const warning = scan.warning;
  if (!warning) return [];
  const lines = [`> **Warning: ${mdText(warning.title)}**`];
  if (warning.body) lines.push(`> ${mdText(warning.body)}`);
  if (warning.error) lines.push(`> Server message: ${mdText(warning.error)}`);
  if (scan.notChecked.length > 0) {
    lines.push('>', '> **Not checked:**');
    for (const gap of scan.notChecked) {
      lines.push(
        `> - ${mdText(gap.check)}: ${code(`${gap.name}@${gap.version}`)} (${mdText(gap.text)})`,
      );
    }
  }
  return [...lines, ''];
}

function findingsSection(findings) {
  if (findings.length === 0) {
    return [
      'No findings were recorded for this scan. That does not show the packages are safe; check the coverage above.',
      '',
    ];
  }
  const lines = [
    '| Severity | Package | Advisory | Status | Score | Dependency |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const finding of findings) {
    const advisory = finding.kind === 'vulnerability' ? finding.osvId : finding.signalKind;
    const dependency = `${finding.direct ? 'Direct' : 'Indirect'}${finding.dev ? ', dev' : ''}`;
    lines.push(
      `| ${mdText(severityCell(finding))} | ${mdText(finding.packageName)} ${mdText(finding.versions.join(', '))} | ${mdText(advisory ?? '')} | ${mdText(findingStatusText(finding))} | ${finding.score} | ${dependency} |`,
    );
  }
  lines.push('');

  lines.push('### Finding details', '');
  for (const finding of findings) {
    lines.push(
      `- **${mdText(finding.packageName)}** ${mdText(finding.versions.join(', '))}: ${mdText(finding.summary ?? finding.detail ?? 'No description.')}`,
    );
    if (finding.fixedVersions.length > 0) {
      lines.push(`  - Fixed in (per advisory): ${mdText(finding.fixedVersions.join(', '))}`);
    }
    for (const ref of finding.references) {
      const url = safeHttpUrl(ref.url);
      if (url) lines.push(`  - ${mdText(ref.type ?? 'Reference')}: ${code(url)}`);
    }
  }
  lines.push('');
  return lines;
}

function fixSection(advice) {
  const lines = ['## Fix advice', '', mdText(advice.disclaimer), ''];
  if (advice.items.length === 0) {
    lines.push(
      'No vulnerable packages, so no fixes are suggested. This does not show that nothing else is wrong.',
      '',
    );
    return lines;
  }
  for (const item of advice.items) {
    lines.push(
      `- **${mdText(item.packageName)}** installed ${mdText(item.installed.join(', '))}: ${mdText(item.text)}`,
    );
    if (item.command) lines.push(`  - Command: ${code(item.command)}`);
    if (item.override)
      lines.push(
        `  - Override (test before relying on it): ${code(`"${item.override.name}": "${item.override.version}"`)}`,
      );
  }
  lines.push('');
  return lines;
}

// A Markdown document for one scan. External text is escaped with mdText and shown as text only.
export function renderMarkdown(report) {
  const { project, scan, findings, fixAdvice } = report;
  const severity = scan.counts.bySeverity;
  const lines = [`# DepGuard scan report: ${mdText(project.name)}`, ''];

  lines.push(...warningBlock(scan));

  lines.push(
    '## Scan',
    '',
    `- Scan date: ${scan.date}`,
    `- Status: ${mdText(scan.statusLabel)}`,
    `- Risk score: ${scan.riskScore === null ? 'not available' : `${scan.riskScore} of 100`}`,
    `- Packages checked: ${scan.counts.packages} (direct: ${scan.counts.direct})`,
    `- Built from package.json only (approximate): ${yesNo(scan.approximate)}`,
  );
  if (scan.error) lines.push(`- Scan error: ${mdText(scan.error)}`);
  lines.push('');

  lines.push('## Severity counts', '', '| Severity | Count |', '| --- | --- |');
  for (const level of SEVERITY_ORDER) {
    lines.push(`| ${capitalise(level)} | ${severity[level]} |`);
  }
  lines.push(`| npm signals | ${scan.counts.signals} |`, '');

  lines.push('## Coverage', '', '| Check | Status | Not checked |', '| --- | --- | --- |');
  for (const item of scan.coverage) {
    lines.push(`| ${mdText(item.label)} | ${mdText(item.status)} | ${item.notChecked.length} |`);
  }
  lines.push('');

  lines.push('## Findings', '', ...findingsSection(findings));
  lines.push(...fixSection(fixAdvice));
  return `${lines.join('\n')}\n`;
}
