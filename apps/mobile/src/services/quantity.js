// Same rules as apps/web/pages/products/[id].js addToCart; the backend re-checks stock.
const { translate } = require('@shopwithme/shared');

function maxQuantity(product) {
  return product?.trackInventory ? Math.max(0, Number(product.stock) || 0) : Infinity;
}

// locale picks the message language; English by default.
function quantityError(quantity, product, locale = 'en') {
  if (!Number.isInteger(quantity) || quantity < 1) return translate(locale, 'quantity.min');
  if (quantity > maxQuantity(product)) return translate(locale, 'quantity.max', { count: product.stock });
  return null;
}

module.exports = { maxQuantity, quantityError };
