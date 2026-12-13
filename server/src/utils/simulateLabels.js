require('dotenv').config();

const mongoose = require('mongoose');
const TrainingLabel = require('../models/TrainingLabel');

const MODULES = ['ato', 'scam_receiver', 'collusion'];

function seededRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(random, mean, standardDeviation) {
  const first = Math.max(random(), Number.EPSILON);
  const second = random();
  return mean + standardDeviation * Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second);
}

function poisson(random, mean) {
  const limit = Math.exp(-mean);
  let product = 1;
  let count = 0;
  do {
    count += 1;
    product *= random();
  } while (product > limit);
  return count - 1;
}

function clipped(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function pickFraudFeatures(module, variant, random) {
  if (module === 'ato') {
    const settings = {
      full_takeover: [0.9, 5, 2, 4, 1.3, 0.9],
      quiet_takeover: [1, 0.3, 0, 3.5, 1.2, 0.85],
      subtle: [0.5, 2, 0, 2.2, 1.2, 0.7],
    }[variant];
    return {
      device_changed: Number(random() < settings[0]),
      failed_logins_24h: poisson(random, settings[1]) + settings[2],
      amount_z: clipped(normal(random, settings[3], settings[4]), -10, 10),
      is_new_receiver: Number(random() < settings[5]),
    };
  }
  if (module === 'scam_receiver') {
    if (variant === 'classic') {
      return {
        receiver_complaints: poisson(random, 3) + 2,
        receiver_trust: clipped(normal(random, 28, 12), 0, 100),
        receiver_age_days: Math.floor(random() * 46),
        amount_z: clipped(normal(random, 1.5, 1), -10, 10),
      };
    }
    if (variant === 'new_quiet') {
      return {
        receiver_complaints: poisson(random, 1) + 1,
        receiver_trust: clipped(normal(random, 42, 12), 0, 100),
        receiver_age_days: Math.floor(random() * 21),
        amount_z: clipped(normal(random, 2.5, 1), -10, 10),
      };
    }
    return {
      receiver_complaints: poisson(random, 2) + 1,
      receiver_trust: clipped(normal(random, 45, 15), 0, 100),
      receiver_age_days: 60 + Math.floor(random() * 341),
      amount_z: clipped(normal(random, 1, 1), -10, 10),
    };
  }
  const settings = {
    ring: [8, 4, 0.85, 3, 1, 0.6],
    quiet_ring: [4, 3, 0.6, 1.5, 1, 1.5],
    review_only: [2, 2, 0.5, 2.5, 1, 2],
  }[variant];
  return {
    pair_txn_count: poisson(random, settings[0]) + settings[1],
    both_accounts_new: Number(random() < settings[2]),
    reciprocal_5star_count: poisson(random, settings[3]) + settings[4],
    receiver_other_senders_count: poisson(random, settings[5]),
  };
}

function pickGenuineFeatures(module, index, random) {
  if (module === 'ato') {
    const hardNegative = index < 2;
    return {
      device_changed: Number(random() < 0.05),
      failed_logins_24h: poisson(random, 0.03),
      amount_z: clipped(
        hardNegative ? normal(random, 3.5, 0.8) : normal(random, 0, 1),
        -10,
        10,
      ),
      is_new_receiver: Number(random() < 0.4),
    };
  }
  if (module === 'scam_receiver') {
    const honestNewReceiver = index < 5;
    const largeAmount = index >= 5 && index < 7;
    return {
      receiver_complaints: poisson(random, 0.04),
      receiver_trust: clipped(normal(random, 65, 15), 0, 100),
      receiver_age_days: honestNewReceiver
        ? Math.floor(random() * 31)
        : 30 + Math.floor(random() * 671),
      amount_z: clipped(
        largeAmount ? normal(random, 3, 1.2) : normal(random, 0, 1),
        -10,
        10,
      ),
    };
  }
  if (index < 3) {
    return {
      pair_txn_count: poisson(random, 5) + 3,
      both_accounts_new: 0,
      reciprocal_5star_count: 0,
      receiver_other_senders_count: poisson(random, 4),
    };
  }
  if (index < 5) {
    return {
      pair_txn_count: poisson(random, 0.8),
      both_accounts_new: 1,
      reciprocal_5star_count: poisson(random, 0.1),
      receiver_other_senders_count: poisson(random, 4),
    };
  }
  return {
    pair_txn_count: poisson(random, 0.8),
    both_accounts_new: Number(random() < 0.08),
    reciprocal_5star_count: poisson(random, 0.1),
    receiver_other_senders_count: poisson(random, 4),
  };
}

function createRows(random) {
  const rows = [];
  const variants = {
    ato: [
      ...Array(15).fill('full_takeover'),
      ...Array(9).fill('quiet_takeover'),
      ...Array(6).fill('subtle'),
    ],
    scam_receiver: [
      ...Array(18).fill('classic'),
      ...Array(7).fill('new_quiet'),
      ...Array(5).fill('turned_bad'),
    ],
    collusion: [
      ...Array(18).fill('ring'),
      ...Array(8).fill('quiet_ring'),
      ...Array(4).fill('review_only'),
    ],
  };

  MODULES.forEach((module) => {
    variants[module].forEach((variant) => {
      rows.push({
        module,
        features: pickFraudFeatures(module, variant, random),
        label: 1,
        source: 'simulated_demo',
      });
    });
    for (let index = 0; index < 30; index += 1) {
      rows.push({
        module,
        features: pickGenuineFeatures(module, index, random),
        label: 0,
        source: 'simulated_demo',
      });
    }
  });
  return rows;
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const deleted = await TrainingLabel.deleteMany({ source: 'simulated_demo' });
    if (process.argv.includes('--clean')) {
      console.log(`Removed ${deleted.deletedCount} simulated demo labels.`);
      return;
    }

    const rows = createRows(seededRandom(777));
    await TrainingLabel.insertMany(rows);
    for (const module of MODULES) {
      console.log(`${module}: 30 fraud, 30 genuine simulated demo labels`);
    }
    console.log('The deterministic demo labels were added without creating Transactions.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('Simulated label operation failed:', error);
  process.exitCode = 1;
});
