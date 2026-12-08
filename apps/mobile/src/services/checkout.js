async function checkoutWithConfirmation(api, checkoutData) {
  const { data } = await api.checkout(checkoutData);
  if (!data.order?.id || !data.payUrl) throw new Error('Checkout completed without an order confirmation.');
  return { order: data.order, payUrl: data.payUrl };
}

module.exports = { checkoutWithConfirmation };
