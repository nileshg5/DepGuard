import { describe, expect, it } from 'vitest';
import { csvCell, exportFilename, mdText, safeHttpUrl } from '../src/services/export/safe.js';

describe('csvCell', () => {
  it.each([
    ['=1+1', "'=1+1"],
    ['+1+1', "'+1+1"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
  ])('guards a formula-like cell: %s', (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it('guards a formula with quotes, and quotes the result', () => {
    expect(csvCell('=HYPERLINK("http://evil.test")')).toBe('"\'=HYPERLINK(""http://evil.test"")"');
  });

  it('guards a cell that starts with a tab or a carriage return', () => {
    expect(csvCell('\tdata')).toBe("'\tdata");
    expect(csvCell('\rdata')).toBe('"\'\rdata"');
  });

  it('quotes a cell with a comma, a quote or a line break, doubling the quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
  });

  it('leaves ordinary text and numbers alone', () => {
    expect(csvCell('lodash')).toBe('lodash');
    expect(csvCell(40)).toBe('40');
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('does not add a second quote to a cell that already starts with one', () => {
    expect(csvCell("'=already")).toBe("'=already");
  });
});

describe('mdText', () => {
  it('escapes a Markdown link so it is not a link', () => {
    const out = mdText('[click](http://evil.test)');
    expect(out).not.toMatch(/(^|[^\\])\[/);
    expect(out).toContain('\\[click\\]');
  });

  it('keeps the text on one line', () => {
    expect(mdText('first\nsecond\r\nthird')).toBe('first second third');
  });

  it('escapes a pipe, so it cannot start a new table cell', () => {
    expect(mdText('a|b')).toBe('a\\|b');
  });

  it('escapes headings and HTML tags', () => {
    expect(mdText('# heading')).toBe('\\# heading');
    expect(mdText('<img src=x>')).toBe('\\<img src=x\\>');
  });

  it('returns an empty string for missing values', () => {
    expect(mdText(null)).toBe('');
    expect(mdText(undefined)).toBe('');
  });
});

describe('safeHttpUrl', () => {
  it('keeps http and https links', () => {
    expect(safeHttpUrl('https://github.com/advisories/GHSA-1')).toBe(
      'https://github.com/advisories/GHSA-1',
    );
    expect(safeHttpUrl('http://example.test/a')).toBe('http://example.test/a');
  });

  it.each(['javascript:alert(1)', 'ftp://example.test', 'not a url', '/relative', 42, null])(
    'refuses %s',
    (value) => {
      expect(safeHttpUrl(value)).toBeNull();
    },
  );
});

describe('exportFilename', () => {
  const scanId = '6650f4a1a9b3d4e5f6a7b8ce';

  it('builds a plain slug from the project name, quotes, slashes and line breaks included', () => {
    expect(exportFilename({ projectName: 'My "Shop" / 2026\nNew', scanId, format: 'md' })).toBe(
      `depguard-my-shop-2026-new-${scanId}.md`,
    );
  });

  it('uses csv for the csv format', () => {
    expect(exportFilename({ projectName: 'Shop', scanId, format: 'csv' })).toBe(
      `depguard-shop-${scanId}.csv`,
    );
  });

  it('falls back to "project" when the name has nothing usable', () => {
    expect(exportFilename({ projectName: '"/\\', scanId, format: 'md' })).toBe(
      `depguard-project-${scanId}.md`,
    );
  });

  it('caps the slug at 40 characters', () => {
    const name = exportFilename({ projectName: 'a'.repeat(100), scanId, format: 'md' });
    expect(name.split('-')[1].length).toBeLessThanOrEqual(40);
  });

  it('removes anything that is not a letter, digit or hyphen from the scan id', () => {
    expect(exportFilename({ projectName: 'x', scanId: '../evil"id', format: 'md' })).toBe(
      'depguard-x-evilid.md',
    );
  });
});
