async function checkoutWithConfirmation(api, checkoutData) {
  const { data } = await api.checkout(checkoutData);
  if (!data.order?.id) throw new Error('Checkout completed without an order confirmation.');
  return data.order;
}

module.exports = { checkoutWithConfirmation };
