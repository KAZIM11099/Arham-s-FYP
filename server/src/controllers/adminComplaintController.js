const Complaint = require('../models/Complaint');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const trustService = require('../services/trustService');
const logError = require('../utils/logError');

const listComplaints = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.validatedQuery;
  const filter = status ? { status } : {};
  const [complaints, total] = await Promise.all([
    Complaint.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('transactionId complainantId againstUserId reason description status adminNote createdAt')
      .populate('complainantId', 'name')
      .populate('againstUserId', 'name')
      .lean(),
    Complaint.countDocuments(filter),
  ]);

  return sendResponse(res, 200, 'Complaints retrieved successfully', {
    items: complaints,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

const updateComplaint = asyncHandler(async (req, res) => {
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (complaint.status !== 'pending') {
    throw new ApiError(400, 'Only pending Complaints can be reviewed');
  }

  complaint.status = req.body.status;
  if (req.body.adminNote !== undefined) {
    complaint.adminNote = req.body.adminNote;
  }
  await complaint.save();

  try {
    await trustService.recalculateTrust(
      complaint.againstUserId,
      `complaint_${complaint.status}`,
    );
  } catch (error) {
    logError(`Trust recalculation failed after complaint ${complaint.id}`, error);
  }

  return sendResponse(res, 200, 'Complaint updated successfully', complaint);
});

module.exports = {
  listComplaints,
  updateComplaint,
};
