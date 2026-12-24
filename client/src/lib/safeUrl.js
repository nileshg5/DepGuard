// Advisory and reference links come from the API. Only http and https are allowed as links;
// anything else (javascript:, data:, relative paths) is shown as plain text instead.
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
