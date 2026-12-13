const LoginLog = require('../models/LoginLog');

async function writeLoginLog(req, { user, email, deviceId, success, isNewDevice = false }) {
  return LoginLog.create({
    userId: user?._id,
    email,
    success,
    ip: req.ip,
    deviceId,
    userAgent: req.get('User-Agent'),
    isNewDevice,
  });
}

module.exports = writeLoginLog;
