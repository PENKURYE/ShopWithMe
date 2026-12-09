require('dotenv').config();
const app = require('./app');
const { getProvider } = require('./payments/provider');
const { startPaymentTimer } = require('./payments/timer');
const { commissionBps } = require('./utils/money');

// Stops the server here if a payment setting is wrong.
getProvider();
commissionBps();

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`ShopWithMe API running on http://localhost:${PORT}`);
  startPaymentTimer();
});
