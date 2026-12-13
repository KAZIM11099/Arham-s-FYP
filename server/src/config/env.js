const requiredVariables = ['MONGO_URI', 'JWT_SECRET', 'CLIENT_URL'];

for (const name of requiredVariables) {
  if (!process.env[name] || !process.env[name].trim()) {
    throw new Error(`${name} must be set`);
  }
}

const isProduction = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET.trim();
const otpDemo = (process.env.OTP_DEMO || '').trim().toLowerCase() === 'true';
const secretIsWeak = jwtSecret === 'change_me' || jwtSecret.length < 32;

if (isProduction && secretIsWeak) {
  throw new Error('Production requires a JWT_SECRET of at least 32 characters');
}

if (isProduction && otpDemo) {
  throw new Error('OTP_DEMO must not be true in production');
}

if (process.env.NODE_ENV === 'development') {
  if (secretIsWeak) {
    console.warn('Security warning: use a random JWT_SECRET of at least 32 characters before production.');
  }
  if (otpDemo) {
    console.warn('Security warning: OTP_DEMO exposes simulated verification codes; disable it before production.');
  }
}

module.exports = {
  clientUrl: process.env.CLIENT_URL,
  jwtSecret,
  mongoUri: process.env.MONGO_URI,
  otpDemo,
};
