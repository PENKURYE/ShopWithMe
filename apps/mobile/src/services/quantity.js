// Same rules as apps/web/pages/products/[id].js addToCart; the backend re-checks stock.
function maxQuantity(product) {
  return product?.trackInventory ? Math.max(0, Number(product.stock) || 0) : Infinity;
}

function quantityError(quantity, product) {
  if (!Number.isInteger(quantity) || quantity < 1) return 'Choose a quantity of at least 1.';
  if (quantity > maxQuantity(product)) return `Only ${product.stock} available.`;
  return null;
}

module.exports = { maxQuantity, quantityError };
