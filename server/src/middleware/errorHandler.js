const mongoose = require('mongoose');
const { ZodError } = require('zod');
const ApiError = require('../utils/ApiError');
const sendResponse = require('../utils/sendResponse');

function errorHandler(error, req, res, next) {
  if (error instanceof ZodError) {
    const fields = error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));

    return sendResponse(res, 400, 'Validation failed', { errors: fields });
  }

  if (error.code === 11000) {
    return sendResponse(res, 409, 'A record with this value already exists', null);
  }

  if (error instanceof mongoose.Error.CastError || error.name === 'BSONError') {
    return sendResponse(res, 400, 'Invalid identifier', null);
  }

  if (error instanceof ApiError) {
    return sendResponse(res, error.statusCode, error.message, error.data);
  }

  if (error.statusCode === 413 || error.status === 413) {
    return sendResponse(res, 413, 'Request body is too large', null);
  }

  if (error.statusCode === 400 || error.status === 400) {
    return sendResponse(res, 400, 'Invalid request body', null);
  }

  if (error.statusCode === 404 || error.status === 404) {
    return sendResponse(res, 404, 'Route not found', null);
  }

  if (process.env.NODE_ENV === 'production') {
    console.error('Request failed');
  } else {
    console.error(error.stack || error.message);
  }
  return sendResponse(res, 500, 'Internal server error', null);
}

module.exports = errorHandler;
