require('dotenv').config();
process.env.AI_ENABLED = 'false';

const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { io: createClient } = require('socket.io-client');
const app = require('../app');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const fraudService = require('../services/fraudService');
const notificationService = require('../services/notificationService');
const complaintService = require('../services/complaintService');
const transactionService = require('../services/transactionService');
const { initSocket } = require('../realtime/socket');

function temporaryDatabaseUri(uri) {
  const parsed = new URL(uri);
  const name = parsed.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  parsed.pathname = `/${name}_sockets_${Date.now()}`;
  return parsed.toString();
}

async function createUser(name, tag, role = 'user', status = 'active') {
  return User.create({
    name,
    email: `${tag}-${process.pid}@sockets.test`,
    passwordHash: await bcrypt.hash('SocketTest123', 4),
    role,
    status,
    walletBalance: 5000,
  });
}

function createToken(user) {
  return jwt.sign({ id: String(user._id), role: user.role }, process.env.JWT_SECRET);
}

function waitForEvent(socket, event, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    function onEvent(payload) {
      clearTimeout(timer);
      resolve(payload);
    }
    socket.once(event, onEvent);
  });
}

function connectSocket(baseUrl, token) {
  const socket = createClient(baseUrl, {
    autoConnect: false,
    transports: ['websocket'],
    auth: token ? { token } : {},
    reconnection: false,
  });
  const connected = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connection timed out')), 3000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  socket.connect();
  return connected;
}

async function assertRejectedConnection(baseUrl, token) {
  const socket = createClient(baseUrl, {
    autoConnect: false,
    transports: ['websocket'],
    auth: token ? { token } : {},
    reconnection: false,
  });
  const rejected = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Invalid socket connection was accepted')), 3000);
    socket.once('connect_error', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect', () => {
      clearTimeout(timer);
      reject(new Error('Invalid socket connection was accepted'));
    });
  });
  socket.connect();
  try {
    await rejected;
  } finally {
    socket.disconnect();
  }
}

function assertSafePayload(payload) {
  const serialized = JSON.stringify(payload).toLowerCase();
  assert.equal(serialized.includes('email'), false);
  assert.equal(serialized.includes('otp'), false);
  assert.equal(serialized.includes('deviceid'), false);
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'socket-test-secret';
  await mongoose.connect(temporaryDatabaseUri(process.env.MONGO_URI));
  const httpServer = createServer(app);
  const io = initSocket(httpServer);
  const sockets = [];
  let listening = false;
  const originalCheck = fraudService.check;

  try {
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(0, '127.0.0.1', resolve);
    });
    listening = true;
    const baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
    const [admin, senderA, senderB, receiver, suspended, disconnectTarget] = await Promise.all([
      createUser('Socket Admin', 'admin', 'admin'),
      createUser('Socket Sender A', 'sender-a'),
      createUser('Socket Sender B', 'sender-b'),
      createUser('Socket Receiver', 'receiver'),
      createUser('Suspended Socket User', 'suspended', 'user', 'suspended'),
      createUser('Disconnect Socket User', 'disconnect-target'),
    ]);

    await assertRejectedConnection(baseUrl, null);
    await assertRejectedConnection(baseUrl, 'invalid-token');
    await assertRejectedConnection(
      baseUrl,
      jwt.sign({ id: new mongoose.Types.ObjectId().toString() }, process.env.JWT_SECRET),
    );
    console.log('PASS: missing and invalid JWT socket connections are rejected');

    await assertRejectedConnection(baseUrl, createToken(suspended));
    console.log('PASS: suspended users cannot connect');

    const adminToken = createToken(admin);
    const [adminSocket, socketA, socketB, disconnectSocket] = await Promise.all([
      connectSocket(baseUrl, adminToken),
      connectSocket(baseUrl, createToken(senderA)),
      connectSocket(baseUrl, createToken(senderB)),
      connectSocket(baseUrl, createToken(disconnectTarget)),
    ]);
    sockets.push(adminSocket, socketA, socketB, disconnectSocket);

    const userAEvents = [];
    const userBEvents = [];
    const userAdminEvents = [];
    const adminEvents = [];
    socketA.on('notification:new', (payload) => userAEvents.push(payload));
    socketB.on('notification:new', (payload) => userBEvents.push(payload));
    ['admin:flagged', 'admin:complaint', 'admin:transaction-updated'].forEach((event) => {
      adminSocket.on(event, (payload) => adminEvents.push({ event, payload }));
      socketA.on(event, (payload) => userAdminEvents.push({ event, payload }));
      socketB.on(event, (payload) => userAdminEvents.push({ event, payload }));
    });

    const notificationEvent = waitForEvent(socketA, 'notification:new');
    const notification = await notificationService.create({
      userId: senderA._id,
      type: 'info',
      title: 'Socket test notification',
      message: 'A private notification for Sender A.',
    });
    const receivedNotification = await notificationEvent;
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(receivedNotification.id, String(notification._id));
    assert.equal(userAEvents.length, 1);
    assert.equal(userBEvents.length, 0);
    console.log('PASS: a Sender receives only their own new notification');

    fraudService.check = async () => ({
      riskScore: 0.7,
      decision: 'hold',
      reasons: ['Socket test held payment'],
      features: {
        ruleRisks: { ato: 0, scam_receiver: 0.7, collusion: 0 },
        moduleRisks: { ato: 0, scam_receiver: 0.7, collusion: 0 },
        source: 'rules',
      },
    });
    const flaggedEvent = waitForEvent(adminSocket, 'admin:flagged');
    const held = await transactionService.createTransaction(senderA, {
      receiverId: receiver._id,
      amount: 250,
      description: 'Socket event held payment',
    });
    const flaggedPayload = await flaggedEvent;
    assert.equal(flaggedPayload.transactionId, String(held.transaction._id));
    assert.equal(flaggedPayload.status, 'on_hold');
    assertSafePayload(flaggedPayload);
    assert.equal(userAdminEvents.length, 0);
    console.log('PASS: admin receives safe flagged-payment events; normal users receive no admin events');

    fraudService.check = async () => ({
      riskScore: 0.9,
      decision: 'block',
      reasons: ['Socket test blocked payment'],
      features: {
        ruleRisks: { ato: 0.9, scam_receiver: 0, collusion: 0 },
        moduleRisks: { ato: 0.9, scam_receiver: 0, collusion: 0 },
        source: 'rules',
      },
    });
    const blockedEvent = waitForEvent(adminSocket, 'admin:flagged');
    const blocked = await transactionService.createTransaction(senderB, {
      receiverId: receiver._id,
      amount: 250,
      description: 'Socket event blocked payment',
    });
    const blockedPayload = await blockedEvent;
    assert.equal(blockedPayload.transactionId, String(blocked.transaction._id));
    assert.equal(blockedPayload.status, 'blocked');
    assertSafePayload(blockedPayload);

    const completed = await Transaction.create({
      senderId: senderB._id,
      receiverId: receiver._id,
      amount: 100,
      status: 'completed',
      decision: 'approve',
      reasons: [],
    });
    const complaintEvent = waitForEvent(adminSocket, 'admin:complaint');
    const complaint = await complaintService.createComplaint({
      complainantId: senderB._id,
      transactionId: completed._id,
      reason: 'fraud_scam',
      description: 'Socket complaint event integration test.',
    });
    const complaintPayload = await complaintEvent;
    assert.equal(complaintPayload.complaintId, String(complaint._id));
    assert.equal(complaintPayload.againstName, receiver.name);
    assertSafePayload(complaintPayload);

    const serverBase = `${baseUrl}/api`;
    const updateEvent = waitForEvent(adminSocket, 'admin:transaction-updated');
    const approvalResponse = await fetch(
      `${serverBase}/admin/transactions/${held.transaction._id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'approve', note: 'Socket event test.' }),
      },
    );
    assert.equal(approvalResponse.status, 200);
    const updatePayload = await updateEvent;
    assert.equal(updatePayload.transactionId, String(held.transaction._id));
    assert.equal(updatePayload.status, 'completed');
    assertSafePayload(updatePayload);
    assert.equal(userAdminEvents.length, 0);
    assert.ok(adminEvents.some((entry) => entry.event === 'admin:complaint'));
    console.log('PASS: complaint and transaction updates reach admins with safe payloads');

    const disconnectEvent = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Suspension did not disconnect the user socket')), 3000);
      disconnectSocket.once('disconnect', (reason) => {
        clearTimeout(timer);
        resolve(reason);
      });
    });
    const suspendResponse = await fetch(`${serverBase}/admin/users/${disconnectTarget._id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'suspended', reason: 'Socket disconnect test.' }),
    });
    assert.equal(suspendResponse.status, 200);
    await disconnectEvent;
    console.log('PASS: suspending a user disconnects their active socket');
  } finally {
    fraudService.check = originalCheck;
    sockets.forEach((socket) => socket.disconnect());
    await new Promise((resolve) => io.close(resolve));
    if (listening && httpServer.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

main()
  .then(() => {
    console.log('Socket integration checks passed.');
  })
  .catch((error) => {
    console.error('Socket integration checks failed:', error);
    process.exitCode = 1;
  });
