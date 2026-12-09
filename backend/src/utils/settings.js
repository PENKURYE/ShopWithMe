const { S3_SETTINGS } = require('../storage/s3');

const SAMPLE_SECRET = 'replace-with-a-long-random-string';
const wholeNumber = (value) => /^[1-9]\d*$/.test(value);

// What a live server must have. Messages name the setting, never its value, so no secret reaches a log.
function checkSettings(env) {
  const errors = [];
  const warnings = [];
  if (env.NODE_ENV !== 'production') return { errors, warnings };

  const secret = env.JWT_SECRET || '';
  if (secret.length < 32 || secret === SAMPLE_SECRET) errors.push('JWT_SECRET must be a random text of at least 32 characters');
  if (!env.CLIENT_URL) errors.push("CLIENT_URL must be the website's address, such as https://shop.example.com");
  if (env.API_PUBLIC_URL && !env.API_PUBLIC_URL.startsWith('https://')) errors.push('API_PUBLIC_URL must start with https://');
  if (env.TRUST_PROXY && !wholeNumber(env.TRUST_PROXY)) errors.push('TRUST_PROXY must be the number of proxies in front of the server, such as 1');

  const storage = env.STORAGE || 'folders';
  if (storage === 's3') {
    const absent = S3_SETTINGS.filter((name) => !env[name]);
    if (absent.length) errors.push(`STORAGE="s3" needs ${absent.join(', ')}`);
  } else if (storage === 'folders') {
    warnings.push('STORAGE="folders": the upload folders must be on a disk that survives a restart and a new deploy');
  } else {
    errors.push('STORAGE must be "folders" or "s3"');
  }
  if (!env.SMTP_URL || env.SMTP_URL === 'print') warnings.push('SMTP_URL is not set, so no emails are sent, such as password reset codes');
  if (!env.TRUST_PROXY) warnings.push('TRUST_PROXY is not set: behind the host\'s proxy, every visitor counts as one for the limits on tries');
  return { errors, warnings };
}

module.exports = { checkSettings };
