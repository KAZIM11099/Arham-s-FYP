const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const User = require('../models/User');
const env = require('../config/env');

let io;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        callback(null, origin === env.clientUrl);
      },
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const tokenData = jwt.verify(token, env.jwtSecret);
      if (!mongoose.isValidObjectId(tokenData.id)) {
        return next(new Error('Invalid or expired token'));
      }

      const user = await User.findById(tokenData.id).select('_id role status +sessionVersion');
      if (!user || user.status === 'suspended') {
        return next(new Error('Invalid or suspended account'));
      }
      if ((tokenData.sessionVersion || 0) !== user.sessionVersion) {
        return next(new Error('Invalid or expired token'));
      }

      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      return next();
    } catch (error) {
      return next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    if (socket.data.role === 'admin') socket.join('admins');
  });

  return io;
}

function emitToUser(userId, event, payload) {
  if (!io || !userId) return;
  try {
    io.to(`user:${String(userId)}`).emit(event, payload);
  } catch {
    // Realtime delivery is optional; REST and polling remain available.
  }
}

function emitToAdmins(event, payload) {
  if (!io) return;
  try {
    io.to('admins').emit(event, payload);
  } catch {
    // Realtime delivery is optional; REST and polling remain available.
  }
}

function disconnectUser(userId) {
  if (!io || !userId) return;
  try {
    io.in(`user:${String(userId)}`).disconnectSockets(true);
  } catch {
    // A user status change must not fail because a socket cannot disconnect.
  }
}

module.exports = {
  initSocket,
  emitToUser,
  emitToAdmins,
  disconnectUser,
};
