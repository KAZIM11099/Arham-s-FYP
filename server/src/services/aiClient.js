const fraudConfig = require('../config/fraudConfig');
const MODULES = ['ato', 'scam_receiver', 'collusion'];
const BINARY_FEATURES = new Set(['device_changed', 'is_new_receiver', 'both_accounts_new']);
const NON_NEGATIVE_INTEGER_FEATURES = new Set([
  'failed_logins_24h',
  'receiver_complaints',
  'receiver_age_days',
  'pair_txn_count',
  'reciprocal_5star_count',
  'receiver_other_senders_count',
]);

function isValidRisk(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function sanitizeForAi(features) {
  const payload = {};
  const clippedFeatures = [];

  MODULES.forEach((module) => {
    const moduleFeatures = features?.[module];
    if (!moduleFeatures || typeof moduleFeatures !== 'object') return;

    const sanitizedModule = { ...moduleFeatures };
    Object.entries(sanitizedModule).forEach(([feature, value]) => {
      if (!Number.isFinite(value)) return;

      let sanitizedValue = value;
      if (feature === 'amount_z') {
        sanitizedValue = Math.max(-10, Math.min(10, value));
      } else if (NON_NEGATIVE_INTEGER_FEATURES.has(feature)) {
        sanitizedValue = Math.max(0, Math.trunc(value));
      } else if (BINARY_FEATURES.has(feature)) {
        sanitizedValue = Math.round(Math.max(0, Math.min(1, value)));
      } else if (feature === 'receiver_trust') {
        sanitizedValue = Math.max(0, Math.min(100, value));
      }

      if (!Object.is(value, sanitizedValue)) {
        sanitizedModule[feature] = sanitizedValue;
        clippedFeatures.push(`${module}.${feature}`);
      }
    });

    payload[module] = sanitizedModule;
  });

  return { payload, clippedFeatures };
}

async function getFailedModule(response) {
  try {
    const body = await response.json();
    const details = Array.isArray(body?.detail) ? body.detail : [];
    for (const detail of details) {
      const module = detail?.loc?.find((part) => MODULES.includes(part));
      if (module) return module;
    }
  } catch {
    return 'unknown';
  }
  return 'unknown';
}

async function getJson(pathname, validateResponse) {
  if (!fraudConfig.ai.url || typeof fetch !== 'function') {
    return null;
  }

  let timeout;
  try {
    const controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), 1500);
    const baseUrl = fraudConfig.ai.url.replace(/\/+$/, '');
    const response = await fetch(`${baseUrl}${pathname}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const result = await response.json();
    return validateResponse(result) ? result : null;
  } catch {
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function predict(features) {
  const { payload, clippedFeatures } = sanitizeForAi(features);
  if (clippedFeatures.length) {
    features.aiInputClipped = clippedFeatures;
  }
  if (!fraudConfig.ai.url || typeof fetch !== 'function') {
    return null;
  }

  let timeout;
  try {
    const controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), fraudConfig.ai.timeoutMs);
    const baseUrl = fraudConfig.ai.url.replace(/\/+$/, '');
    const response = await fetch(`${baseUrl}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) {
        const failedModule = await getFailedModule(response);
        console.warn(
          `AI prediction returned HTTP ${response.status} for module ${failedModule}`,
        );
      }
      return null;
    }

    const result = await response.json();
    if (
      !isValidRisk(result?.risks?.ato)
      || !isValidRisk(result?.risks?.scam_receiver)
      || !isValidRisk(result?.risks?.collusion)
      || !Array.isArray(result.reasons)
      || !result.reasons.every((reason) => typeof reason === 'string')
    ) {
      return null;
    }
    return result;
  } catch {
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function getHealth() {
  return getJson('/health', (result) => (
    result?.status === 'ok'
    && result.loaded === true
    && typeof result.model_version === 'string'
    && typeof result.trained_at === 'string'
  ));
}

function getMetrics() {
  return getJson('/metrics', (result) => (
    result
    && result.metrics && typeof result.metrics === 'object'
    && result.importances && typeof result.importances === 'object'
    && result.thresholds && typeof result.thresholds === 'object'
    && Array.isArray(result.notes)
  ));
}

module.exports = {
  predict,
  sanitizeForAi,
  getHealth,
  getMetrics,
};
