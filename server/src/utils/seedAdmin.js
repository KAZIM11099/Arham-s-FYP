require('dotenv').config();

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');
  }

  await connectDB();

  const normalizedEmail = email.trim().toLowerCase();
  const existingAdmin = await User.findOne({ email: normalizedEmail });
  if (existingAdmin) {
    console.log(`Admin account ${normalizedEmail} already exists`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await User.create({
    name: 'Admin',
    email: normalizedEmail,
    passwordHash,
    role: 'admin',
  });
  console.log(`Admin account ${normalizedEmail} created`);
}

async function main() {
  try {
    await seedAdmin();
  } catch (error) {
    console.error('Failed to seed admin:', error);
    process.exitCode = 1;
  } finally {
    try {
      await mongoose.disconnect();
    } catch (error) {
      console.error('Failed to disconnect from MongoDB:', error);
      process.exitCode = 1;
    }
  }
}

main();
