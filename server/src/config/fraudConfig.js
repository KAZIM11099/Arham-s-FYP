const { otpDemo } = require('./env');
const aiEnabledValue = process.env.AI_ENABLED || 'false';

module.exports = {
  thresholds: {
    otp: 0.30, // Risks at or above this value require verification.
    hold: 0.60, // Risks at or above this value need admin review.
    block: 0.85, // Risks at or above this value are blocked.
  },
  defaultAmountZ: {
    limit: 5000, // Default amount threshold for users with little history.
    below: 0, // Default score when the amount is at or below the threshold.
    above: 3, // Default score when the amount is above the threshold.
  },
  minHistoryForZ: 5, // Completed sent Transactions needed for a real amount score.
  windows: {
    failedLoginsHours: 24, // Look back this many hours for failed logins.
    deviceFreshHours: 24, // Treat a new-device token as fresh for this many hours.
    pairDays: 30, // Use this many days for relationship features.
    newAccountDays: 30, // Accounts younger than this are considered new.
  },
  otp: {
    expiresMinutes: 5, // OTPs are valid for this many minutes.
    maxAttempts: 3, // Wrong OTPs allowed before a Transaction is blocked.
    demoMode: otpDemo,
  },
  ai: {
    enabled: aiEnabledValue.toLowerCase() === 'true', // AI is opt-in and disabled by default.
    url: process.env.AI_SERVICE_URL, // Base URL for the future AI service.
    timeoutMs: 2000, // Maximum time to wait for an AI prediction.
    aiAloneCap: 0.84, // AI alone can send a payment to admin review at most, never block it.
    ruleAgreementRisk: 0.60, // A block needs the rules to agree.
  },
  rules: {
    ato: {
      strongFailedLogins: 3, // Failed login threshold that activates the ATO module.
      veryHighFailedLogins: 5, // Higher failed-login threshold for extra points.
      amountZ: 3, // Amount z-score that earns points after a strong ATO signal.
      strongAmountZ: 5, // Amount z-score that activates the ATO module.
      points: {
        deviceChanged: 0.25, // Points for a recently issued new-device token.
        failedLogins: 0.25, // Points for three or four failed logins.
        manyFailedLogins: 0.35, // Points for five or more failed logins.
        amountZ: 0.2, // Points for amount z-score from three to below five.
        highAmountZ: 0.3, // Points for amount z-score of five or higher.
        newReceiver: 0.1, // Weak points for a first payment to this Receiver.
      },
    },
    scamReceiver: {
      strongComplaints: 1, // Complaint count that activates this module.
      manyComplaints: 3, // Higher complaint threshold for extra points.
      lowTrust: 40, // Trust score below this value activates this module.
      veryLowTrust: 25, // Lower trust threshold for extra points.
      veryNewAccountDays: 7, // Receiver age below this earns the stronger weak-signal points.
      newAccountDays: 30, // Receiver age below this earns weak-signal points.
      amountZ: 2, // Amount z-score that earns weak-signal points.
      points: {
        complaints: 0.2, // Points for one or two upheld or pending complaints.
        manyComplaints: 0.4, // Points for three or more upheld or pending complaints.
        lowTrust: 0.2, // Points for trust below 40 and at least 25.
        veryLowTrust: 0.3, // Points for trust below 25.
        veryNewAccount: 0.15, // Weak points for an account younger than seven days.
        newAccount: 0.1, // Weak points for an account younger than 30 days.
        amountZ: 0.1, // Weak points for a high amount z-score.
      },
    },
    collusion: {
      strongPairCount: 4, // Pair transfer count that activates this module.
      manyPairCount: 8, // Higher pair transfer count for extra points.
      strongReciprocalCount: 1, // Reciprocal 5-star pair count that activates this module.
      manyReciprocalCount: 2, // Higher reciprocal count for extra points.
      fewOtherSenders: 1, // At most this many other Senders is a weak signal.
      points: {
        pairCount: 0.2, // Points for four to seven pair Transactions.
        manyPairCount: 0.25, // Points for eight or more pair Transactions, below OTP on its own.
        reciprocalReviews: 0.2, // Points for one reciprocal 5-star pair.
        manyReciprocalReviews: 0.35, // Points for two or more reciprocal pairs.
        bothAccountsNew: 0.02, // Small supporting points when both accounts are new.
        fewOtherSenders: 0.02, // Small supporting points for few other Senders and a corroborating signal.
      },
    },
  },
};
