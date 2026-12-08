// Translation lookup shared by apps/web and apps/mobile. CommonJS so node --test can require it.
const en = require('./en');
const km = require('./km');

const DICTIONARIES = { en, km };
const LOCALES = [{ code: 'en', label: 'English' }, { code: 'km', label: 'ខ្មែរ' }];

// With vars.count, prefers key_one (count 1) or key_other; Khmer has no plural, so it only defines key_other.
function lookup(dict, key, count) {
  if (count === undefined) return dict[key];
  return dict[`${key}_${count === 1 ? 'one' : 'other'}`] ?? dict[`${key}_other`] ?? dict[key];
}

// Chosen language, then English, then the key itself; never undefined.
function translate(locale, key, vars = {}) {
  const dict = DICTIONARIES[locale] || en;
  const text = lookup(dict, key, vars.count) ?? lookup(en, key, vars.count) ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
}

function pickLocale(saved, deviceLanguages = []) {
  if (DICTIONARIES[saved]) return saved;
  return deviceLanguages.some((tag) => String(tag).toLowerCase().startsWith('km')) ? 'km' : 'en';
}

const CATEGORY_KEYS = {
  Beauty: 'category.beauty',
  Electronics: 'category.electronics',
  Fashion: 'category.fashion',
  'Home & Living': 'category.home',
  Sports: 'category.sports',
  Toys: 'category.toys',
  Other: 'category.other',
};

// A category without a key shows its name as written.
function categoryLabelKey(name) {
  return Object.hasOwn(CATEGORY_KEYS, name) ? CATEGORY_KEYS[name] : null;
}

module.exports = { LOCALES, translate, pickLocale, categoryLabelKey };
