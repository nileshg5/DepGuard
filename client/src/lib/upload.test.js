import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, pickPackageFiles } from './upload.js';

function file(name, size = 10) {
  const f = new File(['x'], name, { type: 'application/json' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('pickPackageFiles', () => {
  it('maps the two accepted names to their API field names', () => {
    const pkg = file('package.json');
    const lock = file('package-lock.json');
    const { files, error } = pickPackageFiles([lock, pkg]);
    expect(error).toBeNull();
    expect(files.packageJson).toBe(pkg);
    expect(files.packageLock).toBe(lock);
  });

  it('refuses a file with any other name', () => {
    const { files, error } = pickPackageFiles([file('yarn.lock')]);
    expect(files).toBeNull();
    expect(error).toContain('"yarn.lock" is not accepted');
  });

  it('refuses a file over 5 MB', () => {
    const { files, error } = pickPackageFiles([file('package.json', MAX_FILE_BYTES + 1)]);
    expect(files).toBeNull();
    expect(error).toBe('package.json is larger than 5 MB. Choose a smaller file.');
  });

  it('accepts a file of exactly 5 MB', () => {
    const { files, error } = pickPackageFiles([file('package.json', MAX_FILE_BYTES)]);
    expect(error).toBeNull();
    expect(files.packageJson).toBeTruthy();
  });

  it('refuses two files with the same name', () => {
    const { files, error } = pickPackageFiles([file('package.json'), file('package.json')]);
    expect(files).toBeNull();
    expect(error).toBe('Choose only one package.json.');
  });

  it('asks for a file when none is chosen', () => {
    const { files, error } = pickPackageFiles([]);
    expect(files).toBeNull();
    expect(error).toBe('Choose package.json or package-lock.json.');
  });
});
