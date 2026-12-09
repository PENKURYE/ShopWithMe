const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const storage = require('./storage');
const prisma = require('./config/prisma');

const authRoutes = require('./routes/authRoutes');
const sellerRoutes = require('./routes/sellerRoutes');
const productRoutes = require('./routes/productRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const warrantyRoutes = require('./routes/warrantyRoutes');
const refundRoutes = require('./routes/refundRoutes');
const supportRoutes = require('./routes/supportRoutes');
const addressRoutes = require('./routes/addressRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
// The host's proxy passes on the visitor's address; without this every visitor would look like the proxy.
if (/^[1-9]\d*$/.test(process.env.TRUST_PROXY || '')) app.set('trust proxy', Number(process.env.TRUST_PROXY));

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || '*' }));
// The code in a payment page's address is a secret, so the log leaves it out.
morgan.token('url', (req) => req.originalUrl.replace(/[0-9a-f]{64}/gi, '[code]'));
app.use(morgan('dev'));
app.use(express.json());
// Product pictures. Private files are only sent by their own routes, after checking who asks.
app.get('/uploads/:file', (req, res, next) => storage.send(res, 'public', req.params.file, {
  headers: { 'Cross-Origin-Resource-Policy': 'cross-origin' },
  sendOptions: { maxAge: '1d' },
  notFound: next,
}).catch(next));

// For the host's health check: answers 503 when the database can't be reached.
app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  } catch (error) {
    console.error('Health check: database unavailable:', error.message);
    res.status(503).json({ status: 'database unavailable' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/sellers', sellerRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/warranties', warrantyRoutes);
app.use('/api/refunds', refundRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

// 404 handler
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// Central error handler
app.use((err, req, res, next) => {
  delete err.body; // the whole text of an unreadable request, which can hold passwords or a payer's details
  console.error(err);
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.code && !err.syscall ? 400 : 500); // syscall: a file system or network failure, not bad input
  // Server-side and Prisma errors carry internal details (queries, file paths); keep those in the log only.
  const internal = status >= 500 || /^Prisma/.test(err.name || '');
  res.status(status).json({ error: internal ? 'Internal server error' : err.message || 'Internal server error' });
});

module.exports = app;
