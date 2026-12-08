// New-password rule for the forms. The server enforces its own copy (backend/src/utils/accountRules.js);
// apps/mobile/test/account.test.js checks that the two match. Returns a text key, or null when it's fine.
function passwordProblem(password) {
  if ([...password].length < 8) return 'auth.passwordShort';
  if (new TextEncoder().encode(password).length > 72) return 'auth.passwordLong';
  return null;
}

module.exports = { passwordProblem };
