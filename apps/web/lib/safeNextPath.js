const base = 'http://localhost';

// Returns a path on this site, or the fallback. Parsed the way browsers do, because they drop tabs and newlines and
// resolve dots: "/	/evil.com" and "/.//evil.com" both end up as "//evil.com", another site.
export function safeNextPath(value, fallback = '/') {
  if (typeof value !== 'string' || !value.startsWith('/') || !URL.canParse(value, base)) return fallback;
  const url = new URL(value, base);
  if (url.origin !== base || url.pathname.startsWith('//')) return fallback;
  return url.pathname + url.search + url.hash;
}

export function loginHref(nextPath) {
  const next = safeNextPath(nextPath, '');
  return next ? `/auth/login?next=${encodeURIComponent(next)}` : '/auth/login';
}
