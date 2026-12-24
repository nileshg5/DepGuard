// Client-side checks before a file is sent. The server checks the same things again.
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

const FIELD_BY_NAME = { 'package.json': 'packageJson', 'package-lock.json': 'packageLock' };

// Returns { files: { packageJson?, packageLock? }, error }. Files are matched by their exact names.
export function pickPackageFiles(fileList) {
  const files = {};
  const list = Array.from(fileList ?? []);
  if (list.length === 0) {
    return { files: null, error: 'Choose package.json or package-lock.json.' };
  }
  for (const file of list) {
    const field = FIELD_BY_NAME[file.name];
    if (!field) {
      return {
        files: null,
        error: `"${file.name}" is not accepted. Choose package.json or package-lock.json.`,
      };
    }
    if (file.size > MAX_FILE_BYTES) {
      return { files: null, error: `${file.name} is larger than 5 MB. Choose a smaller file.` };
    }
    if (files[field]) {
      return { files: null, error: `Choose only one ${file.name}.` };
    }
    files[field] = file;
  }
  return { files, error: null };
}

export function describeSelection(files) {
  return Object.values(files)
    .map((file) => file.name)
    .join(', ');
}
