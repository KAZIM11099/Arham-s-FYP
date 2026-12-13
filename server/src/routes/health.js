const express = require('express');
const mongoose = require('mongoose');
const sendResponse = require('../utils/sendResponse');

const router = express.Router();

router.get('/', (req, res) => {
  return sendResponse(res, 200, 'OK', {
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

module.exports = router;
