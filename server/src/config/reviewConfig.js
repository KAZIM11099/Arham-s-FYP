module.exports = {
  minCommentLengthForDuplicateCheck: 10, // Minimum comment length checked for copied text.
  duplicateWindowDays: 30, // Days to search for the reviewer's repeated comment.
  burstMaxReviews: 5, // Maximum reviews allowed before a new review is rejected.
  burstWindowMinutes: 10, // Minutes used for the review burst check.
  reciprocalWindowDays: 30, // Days used to count reciprocal 5-star reviews.
  reciprocalFlagAt: 2, // Reciprocal pairs that flag a review and lower its weight.
  reciprocalZeroAt: 3, // Reciprocal pairs that set a review's weight to zero.
  commentMaxLength: 300, // Maximum review comment length.
};
