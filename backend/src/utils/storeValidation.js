// Store profile validation, shared by becomeSeller (requireAll) and updateStore (partial).
// Returns { data } with trimmed values (blank optional fields -> null), or { error, field }.
const fields = {
  storeName: { label: 'Store name', max: 120 },
  description: { label: 'Store description', max: 3000 },
  logoUrl: { label: 'Logo URL', max: 2048 },
  bannerUrl: { label: 'Banner URL', max: 2048 },
  contactEmail: { label: 'Contact email', max: 254 },
  contactPhone: { label: 'Contact phone', max: 50 },
  addressLine1: { label: 'Address line 1', max: 200 },
  addressLine2: { label: 'Address line 2', max: 200 },
  city: { label: 'City', max: 100 },
  state: { label: 'State', max: 100 },
  country: { label: 'Country', max: 100 },
  postalCode: { label: 'Postal code', max: 30 },
};
const requiredOnCreate = ['storeName', 'addressLine1', 'city', 'country'];

// shortcut: loose placeholder pattern (digits, spaces, + - ( ), 7-20 chars); swap for libphonenumber-js when selling internationally.
function isValidPhone(value) {
  return /^[0-9+\-() ]{7,20}$/.test(value);
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validateStoreProfile(input, { requireAll = false } = {}) {
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const data = {};
  for (const [field, { label, max }] of Object.entries(fields)) {
    const raw = body[field];
    if (raw === undefined) continue;
    if (raw !== null && typeof raw !== 'string') return { error: `${label} must be text`, field };
    const value = raw === null ? null : raw.trim() || null;
    if (value && value.length > max) return { error: `${label} must be ${max} characters or fewer`, field };
    if (value && field === 'contactEmail' && !isValidEmail(value)) return { error: 'Enter a valid contact email', field };
    if (value && field === 'contactPhone' && !isValidPhone(value)) {
      return { error: 'Contact phone may use digits, spaces, +, - and parentheses (7 to 20 characters)', field };
    }
    data[field] = value;
  }
  // storeName can never be cleared; the other required fields are only enforced when creating a store.
  for (const field of requireAll ? requiredOnCreate : ['storeName']) {
    if ((requireAll || field in data) && !data[field]) return { error: `${fields[field].label} is required`, field };
  }
  return { data };
}

module.exports = { validateStoreProfile, isValidPhone };
