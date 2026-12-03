function resolveMobileApiUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Set EXPO_PUBLIC_API_URL before starting the mobile app. See apps/mobile/.env.example.');
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL must be an absolute HTTP or HTTPS API URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('EXPO_PUBLIC_API_URL must use HTTP or HTTPS.');
  }
  return value.trim().replace(/\/+$/, '');
}

// The backend stores upload URLs built from the uploader's host (often http://localhost:4000),
// which a phone can't reach; point those (and relative paths) at the API's origin instead.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]']);

function resolveImageUri(uri, apiUrl) {
  if (typeof uri !== 'string' || !uri.trim()) return '';
  const value = uri.trim();
  if (value.startsWith('data:')) return value;
  const apiOrigin = new URL(apiUrl).origin;
  if (value.startsWith('/')) return `${apiOrigin}${value}`;
  try {
    const url = new URL(value);
    if (LOCAL_HOSTS.has(url.hostname)) return `${apiOrigin}${url.pathname}${url.search}`;
  } catch {
    return '';
  }
  return value;
}

// React Native's <Image> can't draw SVG; return the XML of an inline SVG data URI so it can go to <SvgXml>.
function svgXmlFromDataUri(uri) {
  const match = typeof uri === 'string' && uri.match(/^data:image\/svg\+xml(;base64)?[;,](?:utf8,|charset=[^,]*,)?(.*)$/s);
  if (!match) return null;
  const [, isBase64, data] = match;
  if (!isBase64) return decodeURIComponent(data);
  return typeof atob === 'function' ? atob(data) : Buffer.from(data, 'base64').toString('utf8');
}

module.exports = { resolveMobileApiUrl, resolveImageUri, svgXmlFromDataUri };
