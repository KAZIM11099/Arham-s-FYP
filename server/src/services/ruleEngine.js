const fraudConfig = require('../config/fraudConfig');

function amountContextReason(features, paymentAmount) {
  const context = features.context;
  if (
    !context
    || context.historyCount < fraudConfig.minHistoryForZ
    || !Number.isFinite(context.avgAmount)
    || !Number.isFinite(context.amountRatio)
  ) {
    return 'This Sender has little payment history, so a high amount is treated carefully.';
  }

  const amountText = Number.isFinite(paymentAmount)
    ? ` (PKR ${Math.round(paymentAmount).toLocaleString('en-US')})`
    : '';
  const usualAmount = Math.round(context.avgAmount).toLocaleString('en-US');
  return `The payment amount${amountText} is about ${context.amountRatio.toFixed(1)} times this Sender's usual amount (PKR ${usualAmount}).`;
}

function scoreRules(features, paymentAmount) {
  const risks = {
    ato: 0,
    scam_receiver: 0,
    collusion: 0,
  };
  const reasons = [];
  const ato = features.ato;
  const atoRules = fraudConfig.rules.ato;
  const atoStrong = ato.device_changed === 1
    || ato.failed_logins_24h >= atoRules.strongFailedLogins
    || ato.amount_z >= atoRules.strongAmountZ;

  if (ato.device_changed === 1) {
    risks.ato += atoRules.points.deviceChanged;
    reasons.push({
      module: 'ato',
      text: ato.failed_logins_24h >= atoRules.strongFailedLogins
        ? `Payment made from a new device after ${ato.failed_logins_24h} failed login attempts.`
        : 'Payment made from a recently registered new device.',
    });
  }
  if (ato.failed_logins_24h >= atoRules.strongFailedLogins) {
    risks.ato += ato.failed_logins_24h >= atoRules.veryHighFailedLogins
      ? atoRules.points.manyFailedLogins
      : atoRules.points.failedLogins;
    if (ato.device_changed !== 1) {
      reasons.push({
        module: 'ato',
        text: `${ato.failed_logins_24h} failed login attempts were recorded in the last ${fraudConfig.windows.failedLoginsHours} hours.`,
      });
    }
  }
  if (atoStrong && ato.amount_z >= atoRules.amountZ) {
    risks.ato += ato.amount_z >= atoRules.strongAmountZ
      ? atoRules.points.highAmountZ
      : atoRules.points.amountZ;
    reasons.push({
      module: 'ato',
      text: amountContextReason(features, paymentAmount),
    });
  }
  if (atoStrong && ato.is_new_receiver === 1) {
    risks.ato += atoRules.points.newReceiver;
    reasons.push({
      module: 'ato',
      text: 'This is the Sender\'s first payment to this Receiver.',
    });
  }
  risks.ato = Math.min(1, risks.ato);

  const scam = features.scam_receiver;
  const scamRules = fraudConfig.rules.scamReceiver;
  const scamStrong = scam.receiver_complaints >= scamRules.strongComplaints
    || scam.receiver_trust < scamRules.lowTrust;

  if (scam.receiver_complaints >= scamRules.strongComplaints) {
    risks.scam_receiver += scam.receiver_complaints >= scamRules.manyComplaints
      ? scamRules.points.manyComplaints
      : scamRules.points.complaints;
  }
  if (scam.receiver_trust < scamRules.lowTrust) {
    risks.scam_receiver += scam.receiver_trust < scamRules.veryLowTrust
      ? scamRules.points.veryLowTrust
      : scamRules.points.lowTrust;
  }
  if (scamStrong && (scam.receiver_complaints >= scamRules.strongComplaints
    || scam.receiver_trust < scamRules.lowTrust)) {
    const signals = [];
    if (scam.receiver_complaints > 0) {
      signals.push(`${scam.receiver_complaints} complaints`);
    }
    if (scam.receiver_trust < scamRules.lowTrust) {
      signals.push(`a low trust score (${scam.receiver_trust})`);
    }
    reasons.push({
      module: 'scam_receiver',
      text: `The Receiver has ${signals.join(' and ')}.`,
    });
  }
  if (scamStrong && scam.receiver_age_days < scamRules.newAccountDays) {
    if (scam.receiver_age_days < scamRules.veryNewAccountDays) {
      risks.scam_receiver += scamRules.points.veryNewAccount;
      reasons.push({
        module: 'scam_receiver',
        text: `The Receiver account is only ${scam.receiver_age_days} days old.`,
      });
    } else {
      risks.scam_receiver += scamRules.points.newAccount;
      reasons.push({
        module: 'scam_receiver',
        text: `The Receiver account is ${scam.receiver_age_days} days old.`,
      });
    }
  }
  if (scamStrong && scam.amount_z >= scamRules.amountZ) {
    risks.scam_receiver += scamRules.points.amountZ;
    reasons.push({
      module: 'scam_receiver',
      text: amountContextReason(features, paymentAmount),
    });
  }
  risks.scam_receiver = Math.min(1, risks.scam_receiver);

  const collusion = features.collusion;
  const collusionRules = fraudConfig.rules.collusion;
  const hasCollusionSignalBeyondPaymentCount = (
    collusion.reciprocal_5star_count >= collusionRules.strongReciprocalCount
    || collusion.both_accounts_new === 1
  );
  const collusionStrong = collusion.pair_txn_count >= collusionRules.strongPairCount
    || collusion.reciprocal_5star_count >= collusionRules.strongReciprocalCount;

  if (collusion.pair_txn_count >= collusionRules.strongPairCount) {
    risks.collusion += collusion.pair_txn_count >= collusionRules.manyPairCount
      ? collusionRules.points.manyPairCount
      : collusionRules.points.pairCount;
  }
  if (collusion.reciprocal_5star_count >= collusionRules.strongReciprocalCount) {
    risks.collusion += collusion.reciprocal_5star_count >= collusionRules.manyReciprocalCount
      ? collusionRules.points.manyReciprocalReviews
      : collusionRules.points.reciprocalReviews;
  }
  if (
    collusionStrong
    && hasCollusionSignalBeyondPaymentCount
    && collusion.both_accounts_new === 1
  ) {
    risks.collusion += collusionRules.points.bothAccountsNew;
    reasons.push({
      module: 'collusion',
      text: `Both accounts are less than ${fraudConfig.windows.newAccountDays} days old.`,
    });
  }
  if (
    collusion.pair_txn_count >= collusionRules.strongPairCount
    && hasCollusionSignalBeyondPaymentCount
    && collusion.receiver_other_senders_count <= collusionRules.fewOtherSenders
  ) {
    risks.collusion += collusionRules.points.fewOtherSenders;
    reasons.push({
      module: 'collusion',
      text: `Only ${collusion.receiver_other_senders_count} other Senders paid this Receiver in the last ${fraudConfig.windows.pairDays} days.`,
    });
  }
  if (collusionStrong) {
    if (
      collusion.pair_txn_count >= collusionRules.strongPairCount
      && collusion.reciprocal_5star_count >= collusionRules.strongReciprocalCount
    ) {
      reasons.push({
        module: 'collusion',
        text: `These two accounts have exchanged ${collusion.pair_txn_count} payments in ${fraudConfig.windows.pairDays} days with ${collusion.reciprocal_5star_count} reciprocal 5-star reviews.`,
      });
    } else if (collusion.pair_txn_count >= collusionRules.strongPairCount) {
      reasons.push({
        module: 'collusion',
        text: `These two accounts have exchanged ${collusion.pair_txn_count} payments in ${fraudConfig.windows.pairDays} days.`,
      });
    } else {
      reasons.push({
        module: 'collusion',
        text: `These two accounts have ${collusion.reciprocal_5star_count} reciprocal 5-star review pairs.`,
      });
    }
  }
  risks.collusion = Math.min(1, risks.collusion);

  return { risks, reasons };
}

module.exports = { scoreRules };
