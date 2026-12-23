import { AppError } from '../../utils/AppError.js';

export function invalidFile(message) {
  return new AppError(400, 'INVALID_FILE', message);
}

export function parseJsonObject(buffer, fileName) {
  let data;
  try {
    data = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw invalidFile(`${fileName} is not valid JSON`);
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw invalidFile(`${fileName} must be a JSON object`);
  }
  return data;
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
