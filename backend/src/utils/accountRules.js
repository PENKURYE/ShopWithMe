const { isValidPhone } = require('./storeValidation');

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// packages/shared/src/account.js has a copy for the apps; apps/mobile/test/account.test.js checks they match.
// For new passwords only: older, shorter ones still log in. Returns { password } or { error, field }.
function validatePassword(input) {
  const fail = (error) => ({ error, field: 'password' });
  if (typeof input !== 'string' || [...input].length < 8) return fail('Password must be at least 8 characters');
  // bcrypt ignores everything after 72 bytes.
  if (Buffer.byteLength(input) > 72) return fail('Password is too long');
  return { password: input };
}

// Returns { data } with trimmed values, or { error, field }. A phone that isn't sent is left as it is; blank removes it.
function validateProfile(body) {
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  if (!fullName) return { error: 'Name is required', field: 'fullName' };
  if (fullName.length > 100) return { error: 'Name must be 100 characters or fewer', field: 'fullName' };
  if (body.phone === undefined) return { data: { fullName } };
  const phone = typeof body.phone === 'string' ? body.phone.trim() : body.phone;
  if (phone && (typeof phone !== 'string' || !isValidPhone(phone))) {
    return { error: 'Phone number may use digits, spaces, +, - and parentheses (7 to 20 characters)', field: 'phone' };
  }
  return { data: { fullName, phone: phone || null } };
}

module.exports = { normalizeEmail, validatePassword, validateProfile };
