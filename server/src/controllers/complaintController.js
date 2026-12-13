const Complaint = require('../models/Complaint');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const complaintService = require('../services/complaintService');

const createComplaint = asyncHandler(async (req, res) => {
  const complaint = await complaintService.createComplaint({
    complainantId: req.user._id,
    ...req.body,
  });
  return sendResponse(res, 201, 'Problem reported successfully', complaint);
});

const getMyComplaints = asyncHandler(async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const filter = { complainantId: req.user._id };
  const [complaints, total] = await Promise.all([
    Complaint.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('againstUserId reason status adminNote createdAt')
      .populate('againstUserId', 'name')
      .lean(),
    Complaint.countDocuments(filter),
  ]);

  const items = complaints.map((complaint) => ({
    _id: complaint._id,
    againstUserName: complaint.againstUserId?.name || 'Unknown user',
    reason: complaint.reason,
    status: complaint.status,
    ...(complaint.status === 'pending' || !complaint.adminNote
      ? {}
      : { adminNote: complaint.adminNote }),
    createdAt: complaint.createdAt,
  }));

  return sendResponse(res, 200, 'Your Complaints retrieved successfully', {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

module.exports = {
  createComplaint,
  getMyComplaints,
};
