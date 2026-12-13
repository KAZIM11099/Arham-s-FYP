const fraudConfig = require('../config/fraudConfig');
const featureService = require('./featureService');
const ruleEngine = require('./ruleEngine');
const aiClient = require('./aiClient');
const logError = require('../utils/logError');

const emptyRisks = {
  ato: 0,
  scam_receiver: 0,
  collusion: 0,
};

function chooseDecision(riskScore) {
  if (riskScore < fraudConfig.thresholds.otp) return 'approve';
  if (riskScore < fraudConfig.thresholds.hold) return 'otp';
  if (riskScore < fraudConfig.thresholds.block) return 'hold';
  return 'block';
}

function combineRisks(ruleRisks, aiRisks, config) {
  const final = {};
  const capped = [];

  Object.keys(ruleRisks).forEach((module) => {
    const ruleRisk = ruleRisks[module];
    const aiRisk = aiRisks?.[module];
    if (typeof aiRisk !== 'number') {
      final[module] = ruleRisk;
      return;
    }

    let aiPart = aiRisk;
    if (ruleRisk < config.ai.ruleAgreementRisk) {
      aiPart = Math.min(aiPart, config.ai.aiAloneCap);
      if (aiPart < aiRisk) capped.push(module);
    }
    final[module] = Math.max(ruleRisk, aiPart);
  });

  return { final, capped };
}

function sanitizeAiReason(reason) {
  if (!reason.toLowerCase().includes('z-score')) return reason;
  const colonIndex = reason.indexOf(':');
  if (colonIndex === -1) return 'AI model flagged an unusually high payment amount for this Sender.';
  return `${reason.slice(0, colonIndex + 1)} an unusually high payment amount for this Sender.`;
}

async function check({ sender, receiver, amount, auth = {} }) {
  try {
    const features = await featureService.buildFeatures({
      sender,
      receiver,
      amount,
      auth,
    });
    features.featureVersion = 2;
    const ruleResult = ruleEngine.scoreRules(features, amount);
    const ruleRisks = { ...ruleResult.risks };
    let moduleRisks = { ...ruleRisks };
    const reasons = ruleResult.reasons.map((reason) => reason.text);
    let source = 'rules';
    let aiRisks;
    let aiModelVersion;
    let aiCapped;

    if (fraudConfig.ai.enabled) {
      const aiResult = await aiClient.predict(features);
      if (aiResult) {
        aiRisks = { ...aiResult.risks };
        const combined = combineRisks(ruleRisks, aiRisks, fraudConfig);
        moduleRisks = combined.final;
        aiCapped = combined.capped;
        const combinedReasons = [
          ...reasons,
          ...aiResult.reasons.map(sanitizeAiReason),
        ];
        if (aiCapped.length) {
          combinedReasons.push(
            'AI model flagged this payment strongly, but the rule checks did not confirm it, so it is sent for admin review instead of being blocked.',
          );
        }
        reasons.splice(0, reasons.length, ...new Set(combinedReasons));
        aiModelVersion = aiResult.model_version;
        source = 'rules+ai';
      } else {
        reasons.push('AI service unavailable, rule-based check used');
        source = 'rules (ai unavailable)';
      }
    }

    const riskScore = Number(Math.max(...Object.values(moduleRisks)).toFixed(3));
    features.ruleRisks = ruleRisks;
    if (aiRisks) features.aiRisks = aiRisks;
    if (aiCapped?.length) features.aiCapped = aiCapped;
    if (aiModelVersion) features.aiModelVersion = aiModelVersion;
    features.moduleRisks = moduleRisks;
    features.source = source;

    return {
      riskScore,
      decision: chooseDecision(riskScore),
      reasons,
      features,
      ruleRisks,
      ...(aiRisks ? { aiRisks, aiModelVersion } : {}),
      moduleRisks,
      source,
    };
  } catch (error) {
    logError('Fraud safety check failed; Transaction placed on hold', error);
    const moduleRisks = { ...emptyRisks };
    const features = {
      featureVersion: 2,
      ruleRisks: { ...emptyRisks },
      moduleRisks,
      source: 'rules',
    };
    return {
      riskScore: fraudConfig.thresholds.hold,
      decision: 'hold',
      reasons: ['Safety check could not be completed'],
      features,
      moduleRisks,
      source: 'rules',
    };
  }
}

module.exports = { check, combineRisks, sanitizeAiReason };
