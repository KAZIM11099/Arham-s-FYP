require('dotenv').config();
process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_AUTH_MAX = '6';
process.env.RATE_LIMIT_MAX = '5000';

const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { spawnSync } = require('node:child_process');
const { createServer } = require('node:http');
const { io: createSocketClient } = require('socket.io-client');
const app = require('../app');
const Complaint = require('../models/Complaint');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const WalletTopUp = require('../models/WalletTopUp');
const LoginLog = require('../models/LoginLog');
const TrustHistory = require('../models/TrustHistory');
const { initSocket } = require('../realtime/socket');

function temporaryDatabaseUri(uri) {
  const parsed = new URL(uri);
  const name = parsed.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  parsed.pathname = `/${name}_security_${Date.now()}`;
  return parsed.toString();
}

function printPass(label) {
  console.log(`PASS: ${label}`);
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  const server = createServer(app);
  const io = initSocket(server);
  const sockets = [];
  server.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  await mongoose.connect(temporaryDatabaseUri(process.env.MONGO_URI));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const jwtSecret = process.env.JWT_SECRET;
  const emailSuffix = `${process.pid}-${Date.now()}@security.test`;
  const emails = {
    admin: `admin-${emailSuffix}`,
    first: `first-${emailSuffix}`,
    second: `second-${emailSuffix}`,
    xss: `xss-${emailSuffix}`,
    noSuch: `missing-${emailSuffix}`,
    extra: `extra-${emailSuffix}`,
  };
  let first;
  let second;
  let xssUser;
  let transaction;

  async function request(path, { method = 'GET', token, body, rawBody, origin } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(origin ? { Origin: origin } : {}),
      },
      ...(rawBody !== undefined
        ? { body: rawBody }
        : body !== undefined
          ? { body: JSON.stringify(body) }
          : {}),
    });
    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { response, status: response.status, text, data };
  }

  async function register(email, name = 'Security Test User', extra = {}) {
    return request('/auth/register', {
      method: 'POST',
      body: {
        name,
        email,
        password: 'SecurityTest123',
        deviceId: `security-device-${Date.now()}`,
        ...extra,
      },
    });
  }

  try {
    const headers = await request('/health');
    assert.equal(headers.status, 200);
    assert.equal(headers.response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.response.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(headers.response.headers.get('x-powered-by'), null);
    printPass('Helmet headers are present and X-Powered-By is absent');

    const configPath = require.resolve('../config/env');
    const serverRoot = require('node:path').resolve(__dirname, '../..');
    function checkProductionEnvironment(overrides, expectedFailure) {
      const child = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(configPath)})`], {
        cwd: serverRoot,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          MONGO_URI: process.env.MONGO_URI,
          CLIENT_URL: process.env.CLIENT_URL,
          ...overrides,
        },
      });
      assert.equal(child.status === 0, !expectedFailure, child.stderr);
    }
    checkProductionEnvironment({ JWT_SECRET: 'change_me', OTP_DEMO: 'false' }, true);
    checkProductionEnvironment({ JWT_SECRET: 's'.repeat(48), OTP_DEMO: 'true' }, true);
    checkProductionEnvironment({ JWT_SECRET: 's'.repeat(48), OTP_DEMO: 'false' }, false);
    printPass('Production environment validation rejects weak JWT secrets and demo OTP');

    const injection = await request('/auth/login', {
      method: 'POST',
      body: { email: { $gt: '' }, password: 'x', deviceId: 'injection-device' },
    });
    assert.ok([400, 401].includes(injection.status));
    assert.equal(Boolean(injection.data?.data?.token), false);
    printPass('NoSQL injection login body is rejected without a token');

    first = await User.create({
      name: 'First Security User',
      email: emails.first,
      passwordHash: await bcrypt.hash('SecurityTest123', 4),
      walletBalance: 5000,
    });
    second = await User.create({
      name: 'Second Security User',
      email: emails.second,
      passwordHash: await bcrypt.hash('SecurityTest123', 4),
      walletBalance: 5000,
    });
    const validToken = jwt.sign({ id: String(first._id), role: 'user' }, jwtSecret, { expiresIn: '1h' });
    const invalidTokens = [
      ['tampered token', `${validToken.slice(0, -1)}${validToken.endsWith('a') ? 'b' : 'a'}`],
      ['token signed by another secret', jwt.sign({ id: String(first._id) }, 'not-the-configured-secret')],
      ['alg none token', [
        Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url'),
        Buffer.from(JSON.stringify({ id: String(first._id) })).toString('base64url'),
        '',
      ].join('.')],
      ['expired token', jwt.sign({ id: String(first._id) }, jwtSecret, { expiresIn: -1 })],
    ];
    for (const [label, token] of invalidTokens) {
      const result = await request('/users/me', { token });
      assert.equal(result.status, 401, `${label} must return 401`);
    }
    printPass('Tampered, wrong-secret, alg-none, and expired JWTs return 401');

    const suspendedToken = jwt.sign({ id: String(second._id), role: 'user' }, jwtSecret);
    await User.updateOne({ _id: second._id }, { $set: { status: 'suspended' } });
    const suspendedResponse = await request('/users/me', { token: suspendedToken });
    assert.equal(suspendedResponse.status, 403);
    await User.updateOne({ _id: second._id }, { $set: { status: 'active' } });
    printPass("A suspended user's previously issued token returns 403");

    const unknownLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: emails.noSuch, password: 'WrongPassword1', deviceId: 'security-device' },
    });
    const wrongPassword = await request('/auth/login', {
      method: 'POST',
      body: { email: emails.first, password: 'WrongPassword1', deviceId: 'security-device' },
    });
    assert.equal(unknownLogin.status, 401);
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownLogin.data.message, wrongPassword.data.message);
    printPass('Unknown email and wrong password have the same status and message');

    const extraRegistration = await register(emails.extra, 'Extra Fields User', {
      role: 'admin',
      walletBalance: 1000000,
      trustScore: 100,
      status: 'active',
    });
    assert.equal(extraRegistration.status, 400);
    assert.equal(await User.exists({ email: emails.extra }), null);

    const registration = await register(emails.xss, '<script>alert(1)</script>');
    assert.equal(registration.status, 201);
    assert.match(registration.response.headers.get('content-type'), /application\/json/i);
    assert.equal(registration.text.includes('<script>alert(1)</script>'), true);
    xssUser = await User.findOne({ email: emails.xss });
    assert.equal(xssUser.name, '<script>alert(1)</script>');
    assert.equal(xssUser.role, 'user');
    assert.equal(xssUser.walletBalance, 10000);
    assert.equal(xssUser.trustScore, 50);
    assert.equal(xssUser.status, 'active');
    const xssToken = registration.data.data.token;

    const extraPatch = await request('/users/me', {
      method: 'PATCH',
      token: xssToken,
      body: {
        name: 'Safe Name',
        role: 'admin',
        walletBalance: 1000000,
        trustScore: 100,
        status: 'suspended',
      },
    });
    assert.equal(extraPatch.status, 400);
    xssUser = await User.findById(xssUser._id);
    assert.equal(xssUser.role, 'user');
    assert.equal(xssUser.walletBalance, 10000);
    assert.equal(xssUser.trustScore, 50);
    assert.equal(xssUser.status, 'active');
    printPass('Strict registration and profile schemas reject role and wallet mass assignment');

    transaction = await Transaction.create({
      senderId: first._id,
      receiverId: xssUser._id,
      amount: 100,
      description: 'Security fixture Transaction',
      status: 'completed',
      decision: 'approve',
      features: {},
      otpCode: '654321',
      otpExpiresAt: new Date(),
      otpAttempts: 2,
    });
    const firstToken = validToken;
    const transactionDetail = await request(`/transactions/${transaction._id}`, { token: firstToken });
    for (const field of ['otpCode', 'otpExpiresAt', 'otpAttempts']) {
      assert.equal(JSON.stringify(transactionDetail.data).includes(field), false);
    }
    printPass('Transaction responses omit all OTP storage fields');
    const secondToken = jwt.sign({ id: String(second._id), role: 'user' }, jwtSecret);
    const balanceBefore = (await User.findById(first._id)).walletBalance;
    const invalidAmounts = [0, -1, 'NaN', 1e308, 1.234, '10abc'];
    for (const amount of invalidAmounts) {
      const invalid = await request('/transactions', {
        method: 'POST',
        token: firstToken,
        body: { receiverId: String(xssUser._id), amount, description: 'Invalid amount check' },
      });
      assert.equal(invalid.status, 400, `amount ${String(amount)} must return 400`);
    }
    assert.equal((await User.findById(first._id)).walletBalance, balanceBefore);
    printPass('Invalid payment amounts return 400 without moving wallet funds');

    const largeBody = await request('/users/me', {
      method: 'PATCH',
      token: firstToken,
      rawBody: JSON.stringify({ name: 'x'.repeat(110 * 1024) }),
    });
    assert.equal(largeBody.status, 413);
    printPass('JSON request bodies above 100kb return 413');

    await Notification.create({
      userId: first._id,
      type: 'info',
      title: 'Private notice',
      message: 'Only the owner can mark this read',
    });
    const firstNotification = await Notification.findOne({ userId: first._id });
    const notificationIdor = await request(`/notifications/${firstNotification._id}/read`, {
      method: 'PATCH',
      token: secondToken,
    });
    assert.equal(notificationIdor.status, 404);

    const review = await Review.create({
      transactionId: transaction._id,
      reviewerId: first._id,
      revieweeId: xssUser._id,
      rating: 5,
      comment: '<script>alert(1)</script>',
    });
    const complaint = await Complaint.create({
      transactionId: transaction._id,
      complainantId: first._id,
      againstUserId: xssUser._id,
      reason: 'other',
      description: '<script>alert(1)</script> Plain-text complaint fixture',
    });
    const transactionIdor = await request(`/transactions/${transaction._id}`, { token: secondToken });
    assert.equal(transactionIdor.status, 403);
    const reviewIdor = await request('/reviews', {
      method: 'POST',
      token: secondToken,
      body: { transactionId: String(transaction._id), rating: 5, comment: 'Not a participant' },
    });
    assert.equal(reviewIdor.status, 403);
    const complaintIdor = await request('/complaints', {
      method: 'POST',
      token: secondToken,
      body: {
        transactionId: String(transaction._id),
        reason: 'other',
        description: 'Not part of this Transaction',
      },
    });
    assert.equal(complaintIdor.status, 403);
    assert.deepEqual((await request('/reviews/mine', { token: secondToken })).data.data.items, []);
    assert.deepEqual((await request('/complaints/mine', { token: secondToken })).data.data.items, []);
    printPass('Transaction, notification, review, and complaint IDOR checks are denied');

    const xssReview = await request('/reviews', {
      method: 'POST',
      token: xssToken,
      body: { transactionId: String(transaction._id), rating: 5, comment: '<script>alert(1)</script>' },
    });
    assert.equal(xssReview.status, 201, JSON.stringify(xssReview.data));
    assert.equal(xssReview.data.data.comment, '<script>alert(1)</script>');
    const xssComplaint = await request('/complaints', {
      method: 'POST',
      token: xssToken,
      body: {
        transactionId: String(transaction._id),
        reason: 'other',
        description: '<script>alert(1)</script> This is plain text in JSON',
      },
    });
    assert.equal(xssComplaint.status, 201);
    assert.equal(xssComplaint.data.data.description, '<script>alert(1)</script> This is plain text in JSON');
    assert.equal((await Review.findById(review._id)).comment, '<script>alert(1)</script>');
    assert.equal((await Complaint.findById(complaint._id)).description, '<script>alert(1)</script> Plain-text complaint fixture');
    printPass('Script-like names, review comments, and complaint descriptions remain JSON text');

    const scanPaths = [
      '/users/me',
      '/wallet',
      '/wallet/topups',
      '/transactions?type=all',
      `/transactions/${transaction._id}`,
      '/notifications',
      `/users/search?q=${encodeURIComponent('First Security User')}`,
      `/users/${xssUser._id}/public`,
      '/reviews/mine',
      '/complaints/mine',
    ];
    const forbiddenKeys = new Set([
      'passwordHash',
      'otpCode',
      'otpExpiresAt',
      'otpAttempts',
      'demoOtp',
      'jwtSecret',
    ]);
    const ownEmail = emails.first.toLowerCase();
    const otherEmails = [emails.second, emails.xss].map((email) => email.toLowerCase());
    function inspect(value, endpoint) {
      if (Array.isArray(value)) {
        value.forEach((item) => inspect(item, endpoint));
      } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          assert.equal(forbiddenKeys.has(key), false, `${endpoint} contains forbidden key ${key}`);
          assert.notEqual(
            key.toLowerCase() === 'email' && String(child).toLowerCase() !== ownEmail,
            true,
            `${endpoint} exposes another email field`,
          );
          if (typeof child === 'string') {
            for (const otherEmail of otherEmails) {
              assert.equal(
                child.toLowerCase().includes(otherEmail),
                false,
                `${endpoint} includes another user's email`,
              );
            }
          }
          inspect(child, endpoint);
        }
      }
    }
    for (const path of scanPaths) {
      const result = await request(path, { token: firstToken });
      assert.equal(result.status, 200, `${path} must be readable by the normal user`);
      inspect(result.data, path);
    }
    printPass('Normal-user endpoint JSON omits secret fields and other users emails');

    const corsResponse = await request('/health', { origin: 'http://evil.example' });
    assert.equal(corsResponse.response.headers.get('access-control-allow-origin'), null);
    printPass('Untrusted Origin receives no CORS allow-origin header');

    const adminRouterSource = require('node:fs').readFileSync(
      require.resolve('../routes/admin'),
      'utf8',
    );
    const routePattern = /\brouter\.(get|post|patch|put|delete)\(\s*['"`]([^'"`]+)['"`]/g;
    const routes = [...adminRouterSource.matchAll(routePattern)];
    assert.ok(routes.length > 0, 'admin routes must be discovered from the router source');
    const adminRouteChecks = [];
    for (const [, method, route] of routes) {
      const path = route.replace(/:([A-Za-z0-9_]+)/g, '000000000000000000000001');
      const noToken = await request(`/admin${path}`, {
        method: method.toUpperCase(),
        body: ['post', 'patch', 'put'].includes(method) ? {} : undefined,
      });
      const userResponse = await request(`/admin${path}`, {
        method: method.toUpperCase(),
        token: firstToken,
        body: ['post', 'patch', 'put'].includes(method) ? {} : undefined,
      });
      assert.equal(noToken.status, 401, `no token must be 401 for ${method.toUpperCase()} ${path}`);
      assert.equal(userResponse.status, 403, `normal user must be 403 for ${method.toUpperCase()} ${path}`);
      adminRouteChecks.push(`${method.toUpperCase()} ${path}`);
    }
    printPass(`Every discovered admin route rejects unauthenticated and normal-user requests (${adminRouteChecks.length} routes)`);

    const passwordSocket = createSocketClient(`http://127.0.0.1:${server.address().port}`, {
      transports: ['websocket'],
      auth: { token: firstToken },
      reconnection: false,
    });
    sockets.push(passwordSocket);
    const socketConnected = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket authentication timed out')), 3000);
      passwordSocket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      passwordSocket.once('connect_error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    passwordSocket.connect();
    await socketConnected;
    const disconnected = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Password change did not disconnect the active socket')), 3000);
      passwordSocket.once('disconnect', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const changedPassword = await request('/users/me/password', {
      method: 'PATCH',
      token: firstToken,
      body: { currentPassword: 'SecurityTest123', newPassword: 'SecurityChanged123' },
    });
    assert.equal(changedPassword.status, 200);
    assert.equal((await request('/users/me', { token: firstToken })).status, 401);
    const newSession = await request('/auth/login', {
      method: 'POST',
      body: { email: emails.first, password: 'SecurityChanged123', deviceId: 'new-password-session' },
    });
    assert.equal(newSession.status, 200);
    const newSessionToken = newSession.data.data.token;
    const newSocketTokenData = jwt.verify(newSessionToken, jwtSecret);
    assert.equal(newSocketTokenData.sessionVersion, 1);
    await request('/users/me', { token: newSessionToken });
    await disconnected;
    printPass('Password changes revoke old JWTs and disconnect the active socket');

    let rateLimited = false;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const result = await request('/auth/login', {
        method: 'POST',
        body: { email: emails.noSuch, password: 'WrongPassword1', deviceId: `rate-${attempt}` },
      });
      if (result.status === 429) {
        rateLimited = true;
        const nextAttempt = await request('/auth/login', {
          method: 'POST',
          body: { email: emails.noSuch, password: 'WrongPassword1', deviceId: 'rate-after-limit' },
        });
        assert.equal(nextAttempt.status, 429);
        break;
      }
    }
    assert.equal(rateLimited, true);
    printPass('Auth rate limit returns 429 on the next login after the limit is reached');

    const aiBaseUrl = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
    try {
      const health = await fetch(`${aiBaseUrl}/health`, { signal: AbortSignal.timeout(2000) });
      assert.equal(health.ok, true);
      const noKeyResponse = await fetch(`${aiBaseUrl}/admin/retrain`, {
        method: 'POST',
        signal: AbortSignal.timeout(2000),
      });
      assert.ok([403, 503].includes(noKeyResponse.status));
      const wrongKeyResponse = await fetch(`${aiBaseUrl}/admin/retrain`, {
        method: 'POST',
        headers: { 'X-Service-Key': 'incorrect-test-key' },
        signal: AbortSignal.timeout(2000),
      });
      assert.equal(wrongKeyResponse.status, 403);
      const invalidPrediction = await fetch(`${aiBaseUrl}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ato: { device_changed: 2, failed_logins_24h: 0, amount_z: 0, is_new_receiver: 0 },
        }),
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(invalidPrediction.status, 422);
      printPass('AI admin endpoints reject missing/wrong keys and invalid predictions return 422');
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
      console.log(`SKIP: AI service security checks skipped because ${aiBaseUrl} is not reachable (${error.message})`);
    }

    console.log('Security integration checks passed.');
  } finally {
    await Promise.all([
      Complaint.deleteMany({ $or: [{ complainantId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }, { againstUserId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }] }),
      Review.deleteMany({ $or: [{ reviewerId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }, { revieweeId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }] }),
      Transaction.deleteMany({ _id: transaction?._id }),
      Notification.deleteMany({ userId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }),
      WalletTopUp.deleteMany({ userId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }),
      TrustHistory.deleteMany({ userId: { $in: [first?._id, second?._id, xssUser?._id].filter(Boolean) } }),
      LoginLog.deleteMany({ email: { $in: Object.values(emails) } }),
      User.deleteMany({ email: { $in: Object.values(emails) } }),
    ]);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    sockets.forEach((socket) => socket.disconnect());
    await new Promise((resolve) => io.close(resolve));
  }
}

main().catch((error) => {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
});
