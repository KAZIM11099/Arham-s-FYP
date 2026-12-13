const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');
const healthRoute = require('./routes/health');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const adminRoutes = require('./routes/admin');
const walletRoutes = require('./routes/wallet');
const transactionRoutes = require('./routes/transactions');
const trustRoutes = require('./routes/trust');
const reviewRoutes = require('./routes/reviews');
const complaintRoutes = require('./routes/complaints');
const notificationRoutes = require('./routes/notifications');
const errorHandler = require('./middleware/errorHandler');
const ApiError = require('./utils/ApiError');
const sendResponse = require('./utils/sendResponse');

const app = express();
app.disable('x-powered-by');
function positiveIntegerFromEnv(name, fallback) {
  const configured = Number.parseInt(process.env[name] || String(fallback), 10);
  return Number.isInteger(configured) && configured > 0 ? configured : fallback;
}

const configuredAuthLimit = Number.parseInt(process.env.RATE_LIMIT_AUTH_MAX || '30', 10);
const authLimit = Number.isInteger(configuredAuthLimit) && configuredAuthLimit > 0
  ? configuredAuthLimit
  : 30;
const generalLimit = positiveIntegerFromEnv('RATE_LIMIT_MAX', 100);
const generalWindowMinutes = positiveIntegerFromEnv('RATE_LIMIT_WINDOW_MINUTES', 15);

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, false);
    return callback(null, origin === env.clientUrl ? origin : false);
  },
}));
app.use(express.json({ limit: '100kb' }));
app.use(mongoSanitize());
app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: authLimit,
  handler: (req, res) => sendResponse(res, 429, 'Too many authentication attempts, please try again later', null),
}));
app.use(rateLimit({
  windowMs: generalWindowMinutes * 60 * 1000,
  limit: generalLimit,
  handler: (req, res) => sendResponse(res, 429, 'Too many requests, please try again later', null),
}));

app.use('/api/health', healthRoute);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/trust', trustRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/notifications', notificationRoutes);

app.use((req, res, next) => {
  next(new ApiError(404, 'Route not found'));
});

app.use(errorHandler);

module.exports = app;
