function getTrustLevel(score) {
  if (score >= 80) {
    return 'Highly Trusted';
  }
  if (score >= 60) {
    return 'Trusted';
  }
  if (score >= 40) {
    return 'Caution';
  }
  return 'Risky';
}

module.exports = getTrustLevel;
