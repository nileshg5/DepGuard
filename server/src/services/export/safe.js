// Helpers that make external text safe to put in a CSV cell, a Markdown document or a file name.

// Spreadsheets run a cell that starts with one of these as a formula.
const FORMULA_START = /^[=+\-@\t\r]/;

// A string cell that could be read as a formula gets a leading quote. Numbers are never changed.
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return String(value);
  const guarded = FORMULA_START.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(guarded)) return `"${guarded.replace(/"/g, '""')}"`;
  return guarded;
}

// Escapes Markdown and HTML characters and keeps the text on one line, so it cannot start a
// heading, link, list, table row or HTML tag.
export function mdText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/[\\`*_[\]<>|~#+\-!]/g, (char) => `\\${char}`)
    .trim();
}

// Only http and https links are kept, the same rule the web app uses.
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// depguard-<project slug>-<scan id>.md|csv. The slug is lower-case letters, digits and hyphens.
export function exportFilename({ projectName, scanId, format }) {
  const slug =
    String(projectName ?? '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'project';
  const id = String(scanId ?? '').replace(/[^a-zA-Z0-9]/g, '');
  const extension = format === 'csv' ? 'csv' : 'md';
  return `depguard-${slug}-${id}.${extension}`;
}
