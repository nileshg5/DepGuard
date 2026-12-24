// Where to go after signing in. Only a path inside the app is allowed, never another site.
export function afterSignInPath(from) {
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) return from;
  return '/projects';
}
