const sendResponse = require('../utils/sendResponse');

function ping(req, res) {
  return sendResponse(res, 200, 'Admin OK', null);
}

module.exports = { ping };
