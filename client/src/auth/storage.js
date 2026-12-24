// The sign-in token lives in localStorage so a reload keeps the user signed in until it expires.
const KEY = 'depguard.token';

export function getStoredToken() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function storeToken(token) {
  localStorage.setItem(KEY, token);
}

export function clearStoredToken() {
  localStorage.removeItem(KEY);
}
