import { describe, expect, it } from 'vitest';
import { safeHttpUrl } from './safeUrl.js';

describe('safeHttpUrl', () => {
  it('allows http and https links', () => {
    expect(safeHttpUrl('https://github.com/advisories/GHSA-x')).toBe(
      'https://github.com/advisories/GHSA-x',
    );
    expect(safeHttpUrl('http://example.test/a')).toBe('http://example.test/a');
  });

  it('refuses script, data and relative links', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,<script>x</script>')).toBeNull();
    expect(safeHttpUrl('/relative/path')).toBeNull();
    expect(safeHttpUrl('ftp://example.test/file')).toBeNull();
  });

  it('refuses values that are not strings or not URLs', () => {
    expect(safeHttpUrl(undefined)).toBeNull();
    expect(safeHttpUrl('not a url')).toBeNull();
  });
});
