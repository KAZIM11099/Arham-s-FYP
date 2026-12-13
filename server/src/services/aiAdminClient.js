const ApiError = require('../utils/ApiError');

const REQUEST_TIMEOUT_MS = 3000;

async function request(path, { method = 'GET', body } = {}) {
  const baseUrl = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  const serviceKey = process.env.AI_SERVICE_KEY || '';
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'X-Service-Key': serviceKey,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(503, 'AI service is unavailable or timed out');
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof result.detail === 'string'
      ? result.detail
      : `AI service request failed with status ${response.status}`;
    throw new ApiError(response.status === 409 ? 409 : 502, message);
  }
  return result;
}

function startRetrain() {
  return request('/admin/retrain', { method: 'POST' });
}

function getRetrainStatus() {
  return request('/admin/retrain/status');
}

function getModels() {
  return request('/models');
}

function promote(version) {
  return request('/admin/promote', { method: 'POST', body: { version } });
}

function rollback() {
  return request('/admin/rollback', { method: 'POST', body: {} });
}

module.exports = {
  startRetrain,
  getRetrainStatus,
  getModels,
  promote,
  rollback,
};
