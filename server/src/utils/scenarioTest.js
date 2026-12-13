require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const LoginLog = require('../models/LoginLog');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const TrustHistory = require('../models/TrustHistory');
const User = require('../models/User');
const WalletTopUp = require('../models/WalletTopUp');

const baseUrl = process.env.SCENARIO_API_URL || 'http://localhost:5000/api';
const password = 'Scenario12345';
const runId = `${Date.now()}-${process.pid}`;
const adminDeviceId = `scenario-admin-${runId}`;
const registeredEmails = [];
const rows = [];
let userSequence = 0;
let scenarioMode = 'rules';
const dayMs = 24 * 60 * 60 * 1000;

console.log(
  'If you get 429 errors, set RATE_LIMIT_AUTH_MAX=500 and RATE_LIMIT_MAX=5000 in .env, then restart the server.',
);

function emailFor(name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
  const email = `${slug}-${runId}@scenario.test`;
  registeredEmails.push(email);
  return email;
}

function backdate(daysAgo) {
  return new Date(Date.now() - daysAgo * dayMs);
}

function featureData(result) {
  return result?.body?.data?.transaction?.features
    || result?.body?.data?.features
    || null;
}

function decisionData(result) {
  return result?.body?.data?.transaction?.decision
    || result?.body?.data?.decision
    || result?.body?.data?.transaction?.status
    || 'No response';
}

function riskData(result) {
  const score = result?.body?.data?.transaction?.riskScore
    ?? result?.body?.data?.riskScore;
  return Number.isFinite(Number(score)) ? Number(score).toFixed(3) : '—';
}

function reasonsData(result) {
  return result?.body?.data?.transaction?.reasons
    || result?.body?.data?.reasons
    || [];
}

function formatModuleRisks(risks) {
  if (!risks || typeof risks !== 'object') return '—';
  return ['ato', 'scam_receiver', 'collusion']
    .map((module) => (
      Number.isFinite(risks[module]) ? `${module}=${risks[module].toFixed(3)}` : null
    ))
    .filter(Boolean)
    .join(', ') || '—';
}

function decisionForRisk(risk) {
  if (risk < 0.30) return 'approve';
  if (risk < 0.60) return 'otp';
  if (risk < 0.85) return 'hold';
  return 'block';
}

function decisionFromAiRisks(features) {
  const risks = Object.values(features?.aiRisks || {}).filter(Number.isFinite);
  return risks.length ? decisionForRisk(Math.max(...risks)) : 'Unavailable';
}

async function request(pathname, { method = 'GET', token, body } = {}) {
  let response;
  try {
    response = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    throw new Error(`Could not reach ${baseUrl}: ${error.message}`);
  }
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text };
  }
  return { status: response.status, body: parsed };
}

async function registerUser(name) {
  const email = emailFor(name);
  const response = await request('/auth/register', {
    method: 'POST',
    body: { name, email, password, deviceId: `scenario-device-${runId}` },
  });
  if (response.status !== 201) {
    throw new Error(`Could not register ${name}: ${response.status} ${response.body?.message || ''}`);
  }
  return {
    id: response.body.data.user._id,
    name,
    email,
    token: response.body.data.token,
    deviceId: `scenario-device-${runId}`,
  };
}

async function loginUser(user, deviceId = user.deviceId, loginPassword = password) {
  const response = await request('/auth/login', {
    method: 'POST',
    body: { email: user.email, password: loginPassword, deviceId },
  });
  return response;
}

async function createPayment(sender, receiver, amount, description = 'Scenario test payment') {
  return request('/transactions', {
    method: 'POST',
    token: sender.token,
    body: { receiverId: receiver.id, amount, description },
  });
}

async function setAccountAge(user, days) {
  const createdAt = backdate(days);
  await User.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(user.id) },
    { $set: { createdAt, updatedAt: createdAt } },
  );
}

async function setTrustScore(user, trustScore) {
  await User.updateOne(
    { _id: new mongoose.Types.ObjectId(user.id) },
    { $set: { trustScore } },
  );
}

async function createHistory(sender, receiver, amounts, age = 1) {
  const senderId = new mongoose.Types.ObjectId(sender.id);
  const receiverId = new mongoose.Types.ObjectId(receiver.id);
  const now = Date.now();
  return Transaction.insertMany(amounts.map((amount, index) => {
    const createdAt = new Date(now - (age + index) * 60 * 60 * 1000);
    return {
      senderId,
      receiverId,
      amount,
      description: 'Earlier completed payment history for scenario testing',
      status: 'completed',
      decision: 'approve',
      createdAt,
      updatedAt: createdAt,
    };
  }));
}

async function createComplaintSetup(complainant, receiver, status, index) {
  const transaction = await Transaction.create({
    senderId: new mongoose.Types.ObjectId(complainant.id),
    receiverId: new mongoose.Types.ObjectId(receiver.id),
    amount: 100,
    description: 'Completed setup payment for scenario complaint.',
    status: 'completed',
    decision: 'approve',
    createdAt: backdate(index + 1),
    updatedAt: backdate(index + 1),
  });
  return Complaint.create({
    complainantId: new mongoose.Types.ObjectId(complainant.id),
    againstUserId: new mongoose.Types.ObjectId(receiver.id),
    transactionId: transaction._id,
    reason: 'fraud_scam',
    description: `Scenario complaint ${index + 1}: the payment agreement was not followed.`,
    status,
  });
}

async function createPairHistory(first, second, count, { amount = 100, ageDays = 1 } = {}) {
  const transactions = [];
  for (let index = 0; index < count; index += 1) {
    const sender = index % 2 === 0 ? first : second;
    const receiver = index % 2 === 0 ? second : first;
    const createdAt = backdate(ageDays + index);
    transactions.push(await Transaction.create({
      senderId: new mongoose.Types.ObjectId(sender.id),
      receiverId: new mongoose.Types.ObjectId(receiver.id),
      amount,
      description: 'Earlier pair payment for scenario testing',
      status: 'completed',
      decision: 'approve',
      createdAt,
      updatedAt: createdAt,
    }));
  }
  return transactions;
}

function expectStatus(response, status, message) {
  if (response.status !== status) {
    throw new Error(`${message}; expected HTTP ${status}, received ${response.status}: ${response.body?.message || ''}`);
  }
}

function passesExpected(expected, actual) {
  if (Array.isArray(expected)) return expected.includes(actual);
  return expected === actual;
}

async function runCase({
  id,
  name,
  setup,
  expected,
  action,
  informational = false,
}) {
  let actual = 'Not run';
  let riskScore = '—';
  let reasons = [];
  let features = null;
  let ruleRisks = '—';
  let aiRisks = '—';
  let aiCapApplied = '—';
  let aiAloneDecision = '—';
  let result = 'FAIL';
  let explanation = '';
  try {
    const setupSummary = await setup();
    const response = await action(setupSummary);
    actual = response.actual;
    riskScore = response.riskScore || '—';
    reasons = response.reasons || [];
    features = response.features || null;
    ruleRisks = formatModuleRisks(features?.ruleRisks);
    aiRisks = formatModuleRisks(features?.aiRisks);
    if (response.aiCapApplied !== undefined) {
      aiCapApplied = response.aiCapApplied ? 'Yes' : 'No';
    }
    if (response.aiAloneDecision) aiAloneDecision = response.aiAloneDecision;
    if (informational) {
      result = 'INFO';
      explanation = response.explanation || 'Informational result; this scenario does not fail.';
    } else if (response.pass !== undefined) {
      result = response.pass ? 'PASS' : 'FAIL';
      explanation = response.explanation || '';
    } else {
      result = passesExpected(expected, actual) ? 'PASS' : 'FAIL';
    }
    console.log(`\n${id} ${name}`);
    console.log(`  Set up: ${setupSummary.description || 'Scenario actors and test state prepared.'}`);
    console.log(`  Expected: ${Array.isArray(expected) ? expected.join(' or ') : expected}`);
    console.log(`  Actual: ${actual}`);
    console.log(`  Risk score: ${riskScore}`);
    console.log(`  Reasons: ${reasons.length ? reasons.join('; ') : 'None'}`);
    if (
      scenarioMode === 'rules_ai'
      && formatModuleRisks(features?.ruleRisks) !== '—'
      && formatModuleRisks(features?.aiRisks) === '—'
    ) {
      console.log('  WARNING: AI risk missing, fell back to rules');
    }
    if (informational) {
      console.log(`  Rules-only decision: ${response.rulesDecision || 'Unavailable'}`);
      console.log(`  Decision changed by AI: ${response.decisionChanged ? 'Yes' : 'No'}`);
      console.log(`  AI cap applied: ${aiCapApplied}`);
      console.log(`  AI-alone decision: ${aiAloneDecision}`);
    }
    if (result === 'FAIL' && features) {
      console.log(`  Module risks: ${JSON.stringify({
        rules: features.ruleRisks,
        ai: features.aiRisks,
        final: features.moduleRisks,
      })}`);
      console.log(`  Reasons: ${reasons.join('; ') || 'None'}`);
      console.log(`  Actual features: ${JSON.stringify(features)}`);
      explanation ||= 'The expected fraud state was not reached with the current rule points.';
    }
    if (explanation) console.log(`  Explanation: ${explanation}`);
    console.log(`  ${result}`);
  } catch (error) {
    actual = error.message;
    explanation = error.message;
    console.log(`\n${id} ${name}`);
    console.log(`  Set up: ${setup.description || 'Scenario setup started.'}`);
    console.log(`  Expected: ${Array.isArray(expected) ? expected.join(' or ') : expected}`);
    console.log(`  Actual: ${actual}`);
    console.log('  Risk score: —');
    console.log('  Reasons: Not available');
    console.log('  FAIL');
  }
  rows.push({
    id,
    name,
    expected,
    actual,
    result,
    riskScore,
    ruleRisks,
    aiRisks,
    aiCapApplied,
    aiAloneDecision,
    reasons,
    features,
    explanation,
  });
  return rows[rows.length - 1];
}

function transactionResponse(response) {
  return {
    actual: decisionData(response),
    riskScore: riskData(response),
    reasons: reasonsData(response),
    features: featureData(response),
  };
}

async function runScenarios() {
  let adminToken = null;
  let adminLoginError = '';
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const adminResponse = await request('/auth/login', {
      method: 'POST',
      body: {
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
        deviceId: adminDeviceId,
      },
    });
    if (adminResponse.status === 200) adminToken = adminResponse.body.data.token;
    else adminLoginError = `Admin login returned ${adminResponse.status}: ${adminResponse.body?.message || ''}`;
  } else {
    adminLoginError = 'ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env for S13.';
  }
  if (adminToken) {
    const configResponse = await request('/admin/fraud-config', { token: adminToken });
    const aiStatus = configResponse.body?.data?.ai;
    scenarioMode = configResponse.status === 200
      && aiStatus?.enabled
      && aiStatus?.reachable
      ? 'rules_ai'
      : 'rules';
  }

  const state = {};

  await runCase({
    id: 'S1',
    name: 'Normal payment',
    setup: async () => {
      state.normalSender = await registerUser(`Scenario Sender ${++userSequence}`);
      state.oldReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      const historyReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(state.oldReceiver, 60);
      await createHistory(state.normalSender, historyReceiver, Array(6).fill(500));
      return {
        sender: state.normalSender,
        receiver: state.oldReceiver,
        description: 'Six earlier completed payments of PKR 500 and a separate, 60-day-old Receiver with no prior pair activity.',
      };
    },
    expected: 'approve',
    action: async ({ sender, receiver }) => {
      const response = await createPayment(sender, receiver, 500);
      expectStatus(response, 201, 'Normal payment request failed');
      state.normalTransactionId = response.body.data.transaction._id;
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S2',
    name: 'New device alone',
    setup: async () => {
      const login = await loginUser(state.normalSender, `scenario-new-device-${runId}`);
      expectStatus(login, 200, 'Could not log in on the new device');
      state.newDeviceToken = login.body.data.token;
      return { sender: state.normalSender, receiver: state.oldReceiver, description: 'Same Sender, newly issued device token, regular amount, familiar Receiver.' };
    },
    expected: 'approve',
    action: async ({ sender, receiver }) => {
      const response = await request('/transactions', {
        method: 'POST',
        token: state.newDeviceToken,
        body: { receiverId: receiver.id, amount: 500, description: 'New device only scenario payment' },
      });
      expectStatus(response, 201, 'New-device payment request failed');
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S3',
    name: 'New Receiver alone',
    setup: async () => {
      const login = await loginUser(state.normalSender, state.normalSender.deviceId);
      expectStatus(login, 200, 'Could not restore the known device session');
      state.knownDeviceToken = login.body.data.token;
      state.newOnlyReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(state.newOnlyReceiver, 60);
      return { sender: state.normalSender, receiver: state.newOnlyReceiver, description: 'Known device and ordinary amount paid to a never-before-paid, established Receiver.' };
    },
    expected: 'approve',
    action: async ({ sender, receiver }) => {
      const response = await request('/transactions', {
        method: 'POST',
        token: state.knownDeviceToken,
        body: { receiverId: receiver.id, amount: 500, description: 'New Receiver alone scenario payment' },
      });
      expectStatus(response, 201, 'New-Receiver payment request failed');
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S4',
    name: 'Large amount alone',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      const historyReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 60);
      await createHistory(sender, historyReceiver, [50, 50, 500, 500, 950, 950]);
      return {
        sender,
        receiver,
        description: 'Six varied historic payments averaging PKR 500; PKR 2,000 yields z-score about 4, below the strong ATO threshold.',
      };
    },
    expected: 'approve',
    action: async ({ sender, receiver }) => {
      const response = await createPayment(sender, receiver, 2000, 'Four-times-usual amount only');
      expectStatus(response, 201, 'Large payment request failed');
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S5',
    name: 'Account Takeover (ATO), full signal',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      const historyReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 60);
      await createHistory(sender, historyReceiver, Array(6).fill(500));
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const failed = await loginUser(sender, `scenario-failed-${attempt}-${runId}`, 'WrongScenario123');
        expectStatus(failed, 401, 'Failed login setup did not record an invalid password');
      }
      const newDevice = `scenario-ato-device-${runId}`;
      const login = await loginUser(sender, newDevice);
      expectStatus(login, 200, 'ATO Sender login on a new device failed');
      sender.token = login.body.data.token;
      return {
        sender,
        receiver,
        description: 'Six prior regular payments, five failed login attempts, then successful login from a fresh device.',
      };
    },
    expected: 'block',
    action: async ({ sender, receiver }) => {
      const oldAmount = 3500;
      const amount = 3000;
      const response = await createPayment(sender, receiver, amount, 'Full Account Takeover scenario payment');
      expectStatus(response, 201, 'Account Takeover payment request failed');
      console.log(`  Amount adjustment: S5 old PKR ${oldAmount}; new PKR ${amount}; amount_z ${featureData(response)?.common?.amount_z?.toFixed(1)}.`);
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S6',
    name: 'Account Takeover (ATO), partial signal',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 60);
      await createHistory(sender, receiver, Array(6).fill(500));
      const login = await loginUser(sender, `scenario-partial-ato-${runId}`);
      expectStatus(login, 200, 'Partial ATO fresh-device login failed');
      sender.token = login.body.data.token;
      return { sender, receiver, description: 'New device and high amount, with no failed logins and a familiar Receiver.' };
    },
    expected: ['otp', 'hold'],
    action: async ({ sender, receiver }) => {
      const oldAmount = 3500;
      const amount = 3000;
      const response = await createPayment(sender, receiver, amount, 'Partial Account Takeover scenario payment');
      expectStatus(response, 201, 'Partial Account Takeover payment request failed');
      console.log(`  Amount adjustment: S6 old PKR ${oldAmount}; new PKR ${amount}; amount_z ${featureData(response)?.common?.amount_z?.toFixed(1)}.`);
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S7',
    name: 'Scam Receiver',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 3);
      await setTrustScore(receiver, 22);
      for (let index = 0; index < 3; index += 1) {
        const complainant = await registerUser(`Scenario Sender ${++userSequence}`);
        await createComplaintSetup(complainant, receiver, 'resolved', index);
      }
      return { sender, receiver, description: 'Three-day-old Receiver with trust 22 and three upheld Complaints from distinct users.' };
    },
    expected: ['hold', 'block'],
    action: async ({ sender, receiver }) => {
      const response = await createPayment(sender, receiver, 250, 'Scam Receiver scenario payment');
      expectStatus(response, 201, 'Scam Receiver payment request failed');
      state.adminReviewTransaction = response.body.data.transaction._id;
      state.adminReviewSenderId = sender.id;
      state.adminReviewReceiverId = receiver.id;
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S8',
    name: 'New honest Receiver',
    setup: async () => {
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 3);
      await setTrustScore(receiver, 50);
      return { sender: state.normalSender, receiver, description: 'Three-day-old Receiver, trust 50, no Complaints, normal payment.' };
    },
    expected: 'approve',
    action: async ({ sender, receiver }) => {
      const response = await request('/transactions', {
        method: 'POST',
        token: state.knownDeviceToken,
        body: { receiverId: receiver.id, amount: 500, description: 'New honest Receiver scenario payment' },
      });
      expectStatus(response, 201, 'New honest Receiver payment request failed');
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S9',
    name: 'Collusion',
    setup: async () => {
      const first = await registerUser(`Scenario Sender ${++userSequence}`);
      const second = await registerUser(`Scenario Sender ${++userSequence}`);
      await Promise.all([setAccountAge(first, 15), setAccountAge(second, 15)]);
      const history = await createPairHistory(first, second, 9, { amount: 100 });
      await Review.create([
        {
          transactionId: history[0]._id,
          reviewerId: new mongoose.Types.ObjectId(first.id),
          revieweeId: new mongoose.Types.ObjectId(second.id),
          rating: 5,
          comment: 'Very smooth payment.',
        },
        {
          transactionId: history[1]._id,
          reviewerId: new mongoose.Types.ObjectId(second.id),
          revieweeId: new mongoose.Types.ObjectId(first.id),
          rating: 5,
          comment: 'Quick and helpful.',
        },
      ]);
      return { first, second, description: 'Two 15-day-old accounts, nine small payments, and reciprocal 5-star Reviews.' };
    },
    expected: ['hold', 'block'],
    action: async ({ first, second }) => {
      const response = await createPayment(first, second, 100, 'Tenth Collusion scenario payment');
      expectStatus(response, 201, 'Collusion payment request failed');
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S10',
    name: 'Old friends',
    setup: async () => {
      const first = await registerUser(`Scenario Sender ${++userSequence}`);
      const second = await registerUser(`Scenario Receiver ${++userSequence}`);
      const otherSenderA = await registerUser(`Scenario Sender ${++userSequence}`);
      const otherSenderB = await registerUser(`Scenario Sender ${++userSequence}`);
      await Promise.all([setAccountAge(first, 60), setAccountAge(second, 60)]);
      await createPairHistory(first, second, 5, { amount: 500 });
      for (const otherSender of [otherSenderA, otherSenderB]) {
        await Transaction.create({
          senderId: new mongoose.Types.ObjectId(otherSender.id),
          receiverId: new mongoose.Types.ObjectId(second.id),
          amount: 100,
          description: 'Other Sender payment to established Receiver',
          status: 'completed',
          decision: 'approve',
          createdAt: backdate(2),
          updatedAt: backdate(2),
        });
      }
      return { first, second, description: 'Two 60-day-old accounts, five pair payments, two other Senders, no reciprocal Reviews.' };
    },
    expected: 'approve',
    action: async ({ first, second }) => {
      const response = await createPayment(first, second, 500, 'Old friends scenario payment');
      expectStatus(response, 201, 'Old-friends payment request failed');
      return transactionResponse(response);
    },
  });

  await runCase({
    id: 'S11',
    name: 'OTP verification flow',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 60);
      const login = await loginUser(sender, `scenario-otp-device-${runId}`);
      expectStatus(login, 200, 'OTP scenario new-device login failed');
      sender.token = login.body.data.token;
      return { sender, receiver, description: 'Fresh device plus first payment to an established Receiver reaches OTP under current rule points.' };
    },
    expected: 'otp → completed; incorrect code returns attemptsLeft; 3 incorrect codes → blocked',
    action: async ({ sender, receiver }) => {
      const first = await createPayment(sender, receiver, 50, 'OTP scenario payment');
      expectStatus(first, 201, 'Could not create first OTP payment');
      if (first.body.data.transaction.decision !== 'otp') {
        return {
          pass: false,
          actual: decisionData(first),
          riskScore: riskData(first),
          reasons: reasonsData(first),
          features: featureData(first),
          explanation: 'Current rule points did not create an OTP challenge for the prepared new-device plus first-Receiver signals.',
        };
      }
      const otpTransactionId = first.body.data.transaction._id;
      const privateDetail = await request(`/transactions/${otpTransactionId}`, { token: sender.token });
      expectStatus(privateDetail, 200, 'Sender could not read their own OTP Transaction');
      if (JSON.stringify(privateDetail.body).includes('otpCode')) {
        throw new Error('Transaction details exposed otpCode');
      }
      const secret = await Transaction.findById(otpTransactionId).select('+otpCode');
      const wrong = await request(`/transactions/${otpTransactionId}/verify-otp`, {
        method: 'POST',
        token: sender.token,
        body: { code: '000000' },
      });
      expectStatus(wrong, 400, 'Incorrect OTP was not rejected');
      if (wrong.body.data?.attemptsLeft !== 2) {
        throw new Error('Incorrect OTP response did not return 2 attempts left');
      }
      const completed = await request(`/transactions/${otpTransactionId}/verify-otp`, {
        method: 'POST',
        token: sender.token,
        body: { code: secret.otpCode },
      });
      expectStatus(completed, 200, 'Correct OTP did not complete payment');
      if (completed.body.data.transaction.status !== 'completed') {
        throw new Error(`Correct OTP resulted in ${completed.body.data.transaction.status}`);
      }

      const secondSender = await registerUser(`Scenario Sender ${++userSequence}`);
      const secondReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(secondReceiver, 60);
      const secondLogin = await loginUser(secondSender, `scenario-otp-block-${runId}`);
      expectStatus(secondLogin, 200, 'Could not log in on OTP block device');
      secondSender.token = secondLogin.body.data.token;
      const secondPayment = await createPayment(secondSender, secondReceiver, 50, 'OTP block scenario payment');
      expectStatus(secondPayment, 201, 'Could not create OTP block payment');
      if (secondPayment.body.data.transaction.decision !== 'otp') {
        return {
          pass: false,
          actual: `First OTP completed; second decision ${decisionData(secondPayment)}`,
          riskScore: riskData(secondPayment),
          reasons: reasonsData(secondPayment),
          features: featureData(secondPayment),
          explanation: 'The second prepared case did not reach OTP, so the three-attempt block could not be exercised.',
        };
      }
      const secondId = secondPayment.body.data.transaction._id;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const wrongAttempt = await request(`/transactions/${secondId}/verify-otp`, {
          method: 'POST',
          token: secondSender.token,
          body: { code: '000000' },
        });
        if (attempt < 2) expectStatus(wrongAttempt, 400, 'Wrong OTP attempt did not return an error');
        else expectStatus(wrongAttempt, 200, 'Third wrong OTP attempt did not block the payment');
      }
      const blocked = await Transaction.findById(secondId);
      if (blocked.status !== 'blocked') throw new Error(`Three wrong codes ended with ${blocked.status}`);
      return {
        pass: true,
        actual: 'otp → completed; wrong code → 2 attempts left; 3 wrong codes → blocked',
        riskScore: riskData(first),
        reasons: reasonsData(first),
      };
    },
  });

  await runCase({
    id: 'S12',
    name: 'Hard rules',
    setup: async () => {
      const user = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      return { user, receiver, description: 'Self-payment, balance overrun, and suspended-account login checks.' };
    },
    expected: 'self payment 400; insufficient balance 400; suspended login 403',
    action: async ({ user }) => {
      const self = await request('/transactions', {
        method: 'POST',
        token: user.token,
        body: { receiverId: user.id, amount: 100, description: 'Self-payment hard rule' },
      });
      expectStatus(self, 400, 'Self-payment was not rejected');
      const insufficient = await request('/transactions', {
        method: 'POST',
        token: user.token,
        body: { receiverId: state.oldReceiver.id, amount: 10001, description: 'Insufficient balance hard rule' },
      });
      expectStatus(insufficient, 400, 'Insufficient-balance payment was not rejected');
      await User.updateOne({ _id: new mongoose.Types.ObjectId(user.id) }, { $set: { status: 'suspended' } });
      const suspendedLogin = await loginUser(user, `scenario-suspended-${runId}`);
      expectStatus(suspendedLogin, 403, 'Suspended Sender login was not rejected');
      return {
        actual: 'self payment 400; insufficient balance 400; suspended login 403',
        reasons: [self.body.message, insufficient.body.message, suspendedLogin.body.message],
      };
    },
  });

  await runCase({
    id: 'S13',
    name: 'Admin approval flow',
    setup: async () => {
      if (!adminToken) {
        return { transactionId: null, description: adminLoginError };
      }
      const sender = state.normalSender;
      const receiver = state.oldReceiver;
      const oldAmount = 500;
      const amount = 3000;
      await Promise.all([
        User.updateOne(
          { _id: new mongoose.Types.ObjectId(sender.id) },
          { $set: { walletBalance: 5000 } },
        ),
        User.updateOne(
          { _id: new mongoose.Types.ObjectId(receiver.id) },
          { $set: { walletBalance: 500 } },
        ),
      ]);
      const moduleRisks = { ato: 0.7, scam_receiver: 0, collusion: 0 };
      const transaction = await Transaction.create({
        senderId: new mongoose.Types.ObjectId(sender.id),
        receiverId: new mongoose.Types.ObjectId(receiver.id),
        amount,
        description: 'Scenario-created payment held for admin review.',
        status: 'on_hold',
        decision: 'hold',
        riskScore: 0.7,
        reasons: [
          'Payment made from a new device after five failed login attempts.',
          'This is the Sender’s first payment to this Receiver.',
        ],
        features: {
          context: {
            avgAmount: 500,
            amountRatio: 6,
            historyCount: 6,
          },
          common: { amount_z: 10 },
          ato: {
            device_changed: 1,
            failed_logins_24h: 5,
            amount_z: 10,
            is_new_receiver: 1,
          },
          scam_receiver: {
            receiver_complaints: 0,
            receiver_trust: 50,
            receiver_age_days: 60,
            amount_z: 0,
          },
          collusion: {
            pair_txn_count: 0,
            both_accounts_new: 0,
            reciprocal_5star_count: 0,
            receiver_other_senders_count: 4,
          },
          ruleRisks: moduleRisks,
          moduleRisks,
          source: 'rules',
        },
      });
      console.log(`  Amount adjustment: S13 old PKR ${oldAmount}; new PKR ${amount}; amount_z 10.0.`);
      state.adminReviewTransaction = transaction._id;
      state.adminReviewSenderId = sender.id;
      state.adminReviewReceiverId = receiver.id;
      return {
        transactionId: state.adminReviewTransaction,
        description: 'A directly created on_hold Transaction between two funded scenario users; no fraud scoring or extra login is used.',
      };
    },
    expected: 'completed once; second approve 409',
    action: async ({ transactionId }) => {
      if (!adminToken) throw new Error(adminLoginError);
      if (!transactionId) throw new Error('Could not create an on_hold Transaction for the admin decision.');
      const beforeTransaction = await Transaction.findById(transactionId);
      if (beforeTransaction.status !== 'on_hold') {
        const failedTransaction = state.adminReviewInitialResult;
        return {
          pass: false,
          actual: `${failedTransaction.decision || failedTransaction.status} (not on_hold)`,
          riskScore: failedTransaction.riskScore,
          reasons: failedTransaction.reasons || [],
          features: failedTransaction.features,
          explanation: `The combined risk produced ${beforeTransaction.status} before admin review.`,
        };
      }
      const senderBefore = await User.findById(state.adminReviewSenderId).select('walletBalance');
      const receiverBefore = await User.findById(state.adminReviewReceiverId).select('walletBalance');
      const approved = await request(`/admin/transactions/${transactionId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'approve', note: 'Scenario test approval.' },
      });
      expectStatus(approved, 200, 'Admin could not approve the held Transaction');
      if (approved.body.data.transaction.status !== 'completed') {
        throw new Error(`Admin approval returned ${approved.body.data.transaction.status}`);
      }
      const senderAfter = await User.findById(state.adminReviewSenderId).select('walletBalance');
      const receiverAfter = await User.findById(state.adminReviewReceiverId).select('walletBalance');
      const amount = beforeTransaction.amount;
      if (senderAfter.walletBalance !== senderBefore.walletBalance - amount
        || receiverAfter.walletBalance !== receiverBefore.walletBalance + amount) {
        throw new Error('Admin approval did not transfer funds exactly once.');
      }
      const repeated = await request(`/admin/transactions/${transactionId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'approve' },
      });
      expectStatus(repeated, 409, 'Repeated admin approval did not return 409');
      const afterRepeatSender = await User.findById(state.adminReviewSenderId).select('walletBalance');
      if (afterRepeatSender.walletBalance !== senderAfter.walletBalance) {
        throw new Error('Repeated approval moved money a second time.');
      }
      return { actual: 'completed once; second approve 409', reasons: approved.body.data.transaction.reasons || [] };
    },
  });

  await runCase({
    id: 'S14',
    name: 'Transaction privacy',
    setup: async () => {
      const outsider = state.scenarioOutsider || await registerUser(`Scenario Sender ${++userSequence}`);
      state.scenarioOutsider = outsider;
      return {
        transactionId: state.normalTransactionId,
        outsider,
        description: 'A third user requests another pair’s Transaction; participant detail is checked for OTP leakage.',
      };
    },
    expected: 'third party 403; participant detail contains no otpCode',
    action: async ({ transactionId, outsider }) => {
      if (!transactionId) throw new Error('S1 did not create a Transaction for the privacy check.');
      const thirdParty = await request(`/transactions/${transactionId}`, { token: outsider.token });
      expectStatus(thirdParty, 403, 'Third-party Transaction detail was not forbidden');
      if (JSON.stringify(thirdParty.body).includes('otpCode')) {
        throw new Error('Forbidden Transaction response included otpCode');
      }
      const ownerDetail = await request(`/transactions/${transactionId}`, { token: state.normalSender.token });
      expectStatus(ownerDetail, 200, 'Sender could not read their Transaction detail');
      if (Object.hasOwn(ownerDetail.body.data, 'otpCode')
        || JSON.stringify(ownerDetail.body.data).includes('otpCode')) {
        throw new Error('Transaction detail exposed otpCode');
      }
      return {
        actual: 'third party 403; participant detail contains no otpCode',
        reasons: [],
      };
    },
  });

  await runCase({
    id: 'S15',
    name: 'Subtle Account Takeover (ATO)',
    informational: true,
    expected: 'Informational: same device, two failed logins, new Receiver, and amount about 2.2x the usual',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      const historyReceiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      await setAccountAge(receiver, 60);
      await createHistory(sender, historyReceiver, [100, 250, 450, 550, 750, 900]);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const failed = await loginUser(sender, sender.deviceId, 'WrongScenario123');
        expectStatus(failed, 401, 'Subtle ATO failed-login setup did not fail as expected');
      }
      const knownDeviceLogin = await loginUser(sender, sender.deviceId);
      expectStatus(knownDeviceLogin, 200, 'Could not log in on the known device');
      sender.token = knownDeviceLogin.body.data.token;
      return {
        sender,
        receiver,
        description: 'Known device, two failed logins, first payment to a Receiver, and PKR 1,100 after six payments averaging PKR 500.',
      };
    },
    action: async ({ sender, receiver }) => {
      const response = await createPayment(sender, receiver, 1100, 'Subtle ATO informational scenario');
      expectStatus(response, 201, 'Subtle ATO payment request failed');
      const features = featureData(response);
      const rulesMax = Math.max(...Object.values(features?.ruleRisks || { ato: 0 }));
      const rulesDecision = decisionForRisk(rulesMax);
      const actual = decisionData(response);
      return {
        ...transactionResponse(response),
        rulesDecision,
        decisionChanged: Boolean(features?.aiRisks) && rulesDecision !== actual,
        aiCapApplied: Boolean(features?.aiCapped?.length),
        aiAloneDecision: decisionFromAiRisks(features),
        explanation: features?.aiRisks
          ? `Rules-only decision: ${rulesDecision}; combined decision: ${actual}.`
          : `AI risk unavailable; rules-only decision: ${rulesDecision}; actual decision: ${actual}.`,
      };
    },
  });

  await runCase({
    id: 'S16',
    name: 'Subtle Scam Receiver',
    informational: true,
    expected: 'Informational: Receiver has one upheld Complaint, trust about 45, and is 10 days old',
    setup: async () => {
      const sender = await registerUser(`Scenario Sender ${++userSequence}`);
      const receiver = await registerUser(`Scenario Receiver ${++userSequence}`);
      const complainant = await registerUser(`Scenario Sender ${++userSequence}`);
      await setAccountAge(receiver, 10);
      await setTrustScore(receiver, 45);
      await createComplaintSetup(complainant, receiver, 'resolved', 1);
      return {
        sender,
        receiver,
        description: 'Ten-day-old Receiver with trust 45 and one upheld Complaint.',
      };
    },
    action: async ({ sender, receiver }) => {
      const response = await createPayment(sender, receiver, 500, 'Subtle Scam Receiver informational scenario');
      expectStatus(response, 201, 'Subtle Scam Receiver payment request failed');
      const features = featureData(response);
      const rulesMax = Math.max(...Object.values(features?.ruleRisks || { scam_receiver: 0 }));
      const rulesDecision = decisionForRisk(rulesMax);
      const actual = decisionData(response);
      return {
        ...transactionResponse(response),
        rulesDecision,
        decisionChanged: Boolean(features?.aiRisks) && rulesDecision !== actual,
        aiCapApplied: Boolean(features?.aiCapped?.length),
        aiAloneDecision: decisionFromAiRisks(features),
        explanation: features?.aiRisks
          ? `Rules-only decision: ${rulesDecision}; combined decision: ${actual}.`
          : `AI risk unavailable; rules-only decision: ${rulesDecision}; actual decision: ${actual}.`,
      };
    },
  });
}

async function cleanupScenarioData() {
  const users = await User.find({ email: { $in: registeredEmails } }).select('_id').lean();
  const userIds = users.map((user) => user._id);
  const transactions = await Transaction.find({
    $or: [{ senderId: { $in: userIds } }, { receiverId: { $in: userIds } }],
  }).select('_id').lean();
  const transactionIds = transactions.map((transaction) => transaction._id);
  await Promise.all([
    Transaction.deleteMany({ _id: { $in: transactionIds } }),
    Review.deleteMany({
      $or: [
        { reviewerId: { $in: userIds } },
        { revieweeId: { $in: userIds } },
        { transactionId: { $in: transactionIds } },
      ],
    }),
    Complaint.deleteMany({
      $or: [
        { complainantId: { $in: userIds } },
        { againstUserId: { $in: userIds } },
        { transactionId: { $in: transactionIds } },
      ],
    }),
    TrustHistory.deleteMany({ userId: { $in: userIds } }),
    LoginLog.deleteMany({
      $or: [
        { userId: { $in: userIds } },
        { email: { $in: registeredEmails } },
        { deviceId: adminDeviceId },
      ],
    }),
    Notification.deleteMany({ userId: { $in: userIds } }),
    WalletTopUp.deleteMany({ userId: { $in: userIds } }),
    User.deleteMany({ _id: { $in: userIds }, email: { $in: registeredEmails } }),
  ]);
}

function summaryTable() {
  const rowsForMarkdown = [
    '| Scenario | Expected | Actual | Rules risks | AI risks | AI cap | AI-alone decision | Result |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => (
      `| ${row.id} ${row.name} | ${String(Array.isArray(row.expected) ? row.expected.join(' or ') : row.expected).replaceAll('|', '\\|')} | ${String(row.actual).replaceAll('|', '\\|')} | ${row.ruleRisks} | ${row.aiRisks} | ${row.aiCapApplied} | ${row.aiAloneDecision} | ${row.result} |`
    )),
  ];
  console.log('\nScenario summary:');
  console.table(rows.map((row) => ({
    scenario: `${row.id} ${row.name}`,
    expected: Array.isArray(row.expected) ? row.expected.join(' or ') : row.expected,
    actual: row.actual,
    rulesRisk: row.ruleRisks,
    aiRisk: row.aiRisks,
    aiCap: row.aiCapApplied,
    aiAloneDecision: row.aiAloneDecision,
    result: row.result,
  })));
  const failed = rows.filter((row) => row.result === 'FAIL').length;
  const passed = rows.length - failed;
  console.log(`${passed} of ${rows.length} scenarios passed`);
  const markdown = [
    '# Scenario Test Results',
    '',
    `Run date: ${new Date().toISOString()}`,
    '',
    ...rowsForMarkdown,
    '',
    `**${passed} of ${rows.length} scenarios passed.**`,
    '',
    ...rows.filter((row) => row.result === 'FAIL').flatMap((row) => [
      `### ${row.id} ${row.name}`,
      '',
      `- Expected: ${Array.isArray(row.expected) ? row.expected.join(' or ') : row.expected}`,
      `- Actual: ${row.actual}`,
      `- Risk score: ${row.riskScore}`,
      `- Rules risks: ${row.ruleRisks}`,
      `- AI risks: ${row.aiRisks}`,
      `- AI cap applied: ${row.aiCapApplied}`,
      `- AI-alone decision: ${row.aiAloneDecision}`,
      `- Reasons: ${row.reasons.join('; ') || 'None'}`,
      ...(row.features ? [`- Features: \`${JSON.stringify(row.features)}\``] : []),
      ...(row.explanation ? [`- Explanation: ${row.explanation}`] : []),
      '',
    ]),
  ].join('\n');
  const resultFile = scenarioMode === 'rules_ai'
    ? 'scenario_results_rules_ai.md'
    : 'scenario_results_rules.md';
  const resultPath = path.resolve(__dirname, '..', '..', '..', 'docs', resultFile);
  fs.writeFileSync(resultPath, markdown, 'utf8');
  return failed;
}

async function main() {
  let connected = false;
  try {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
    await mongoose.connect(process.env.MONGO_URI);
    connected = true;
    await runScenarios();
  } catch (error) {
    console.error('Scenario runner failed before all scenarios completed:', error);
    if (!rows.length) {
      rows.push({
        id: 'RUN',
        name: 'Scenario runner startup',
        expected: 'HTTP app and local MongoDB available',
        actual: error.message,
        result: 'FAIL',
        reasons: [],
      });
    }
  } finally {
    if (connected) {
      try {
        await cleanupScenarioData();
      } catch (error) {
        console.error('Scenario data cleanup failed:', error);
        rows.push({
          id: 'CLEANUP',
          name: 'Scenario data cleanup',
          expected: 'all temporary scenario data removed',
          actual: error.message,
          result: 'FAIL',
          reasons: [],
        });
      }
      await mongoose.disconnect();
    }
    const passed = summaryTable();
    if (passed > 0) process.exitCode = 1;
  }
}

main();
