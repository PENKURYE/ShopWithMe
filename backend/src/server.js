require('dotenv').config();
const app = require('./app');
const { getProvider } = require('./payments/provider');

getProvider(); // stops the server here if PAYMENTS is wrong

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`ShopWithMe API running on http://localhost:${PORT}`);
});
