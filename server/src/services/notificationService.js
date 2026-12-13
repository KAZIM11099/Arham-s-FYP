const Notification = require('../models/Notification');
const { emitToUser } = require('../realtime/socket');

async function create({ userId, type, title, message, transactionId }) {
  const notification = await Notification.create({
    userId,
    type,
    title,
    message,
    ...(transactionId ? { transactionId } : {}),
  });

  emitToUser(userId, 'notification:new', {
    id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    transactionId: notification.transactionId
      ? String(notification.transactionId)
      : null,
    createdAt: notification.createdAt,
  });

  return notification;
}

module.exports = { create };
