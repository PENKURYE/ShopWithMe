// Shipping / buyer address validation, shared by checkout and the address book.
// Returns { address } or { error, field }.
function validateShippingAddress(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Shipping address is required' };
  }

  const requiredFields = {
    line1: 'Street address',
    city: 'City',
    country: 'Country',
    zip: 'Postal code',
  };
  const address = {};
  for (const [field, label] of Object.entries(requiredFields)) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      return { error: `${label} is required`, field };
    }
    if (input[field].trim().length > 160) return { error: `${label} must be 160 characters or fewer`, field };
    address[field] = input[field].trim();
  }

  for (const field of ['label', 'line2', 'state']) {
    if (input[field] !== undefined && input[field] !== null && typeof input[field] !== 'string') {
      return { error: `Invalid ${field}`, field };
    }
    const value = input[field]?.trim() || null;
    if (value && value.length > 160) return { error: `${field} must be 160 characters or fewer`, field };
    address[field] = value;
  }
  address.label = address.label || 'Home';

  return { address };
}

module.exports = { validateShippingAddress };
