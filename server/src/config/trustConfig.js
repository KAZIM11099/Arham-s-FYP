// Keep trust score weights and thresholds in one place for easy tuning.
module.exports = {
  weights: {
    successRate: 35, // Maximum points for completed Transactions.
    rating: 25, // Maximum points for received Reviews.
    ageVerification: 10, // Maximum points for account age and phone.
    complaints: 20, // Maximum points before upheld complaints lower the score.
    fraudFlags: 10, // Maximum points before held or blocked Transactions lower the score.
  },
  neutralSuccess: 0.5, // Starting success rate before enough final Transactions.
  neutralRating: 0.5, // Starting rating before enough Reviews.
  ageFullDays: 90, // Account age that earns the full age portion.
  ageShare: 0.7, // Share of the ageVerification factor from account age.
  profileShare: 0.3, // Share of the ageVerification factor from adding a phone number.
  complaintWeights: {
    resolved: 1, // Resolved complaints are upheld by an admin.
    pending: 0.5, // Pending complaints count as half a complaint.
    rejected: 0, // Rejected complaints were dismissed.
  },
  complaintMaxCount: 5, // Complaint count that reduces this factor to zero.
  fraudFlagMaxCount: 5, // Flagged Transaction count that reduces this factor to zero.
  fraudWindowDays: 90, // Look-back window used for fraud flags.
  confidenceActivityTarget: 10, // Final Transactions and Reviews for full confidence.
  startScore: 50, // Trust score for a brand new account.
};
