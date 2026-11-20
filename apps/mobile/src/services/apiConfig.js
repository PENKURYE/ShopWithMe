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

module.exports = { resolveMobileApiUrl };
