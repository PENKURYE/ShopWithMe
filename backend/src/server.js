require('dotenv').config();
const { checkSettings } = require('./utils/settings');

// Before anything else: a live server with unsafe settings doesn't start.
const { errors, warnings } = checkSettings(process.env);
warnings.forEach((warning) => console.warn(`Warning: ${warning}`));
if (errors.length) {
  errors.forEach((error) => console.error(`Setting error: ${error}`));
  process.exit(1);
}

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
