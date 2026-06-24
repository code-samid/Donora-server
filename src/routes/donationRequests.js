import { Router } from "express";
import DonationRequest from "../models/DonationRequest.js";
import { requireAuth, requireActive, requireRole } from "../middleware/auth.js";

const router = Router();

const PUBLIC_POPULATE = [
  { path: "requester", select: "name email avatar" },
  { path: "donor", select: "name email avatar" },
];

// Public: pending donation requests only (Blood Donation Requests page)
router.get("/public", async (req, res) => {
  try {
    const { page = 1, limit = 9 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const filter = { status: "pending" };

    const [requests, total] = await Promise.all([
      DonationRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      DonationRequest.countDocuments(filter),
    ]);

    res.json({ requests, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Donor: own donation requests, with status filter + pagination
router.get("/mine", requireAuth, async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const filter = { requester: req.user._id };
    if (status) filter.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [requests, total] = await Promise.all([
      DonationRequest.find(filter)
        .populate(PUBLIC_POPULATE)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      DonationRequest.countDocuments(filter),
    ]);

    res.json({ requests, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Donor dashboard home: 3 most recent of the logged-in user's own requests
router.get("/mine/recent", requireAuth, async (req, res) => {
  try {
    const requests = await DonationRequest.find({ requester: req.user._id })
      .populate(PUBLIC_POPULATE)
      .sort({ createdAt: -1 })
      .limit(3);
    res.json({ requests });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin / Volunteer: all donation requests, with status filter + pagination
router.get("/", requireAuth, requireRole("admin", "volunteer"), async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [requests, total] = await Promise.all([
      DonationRequest.find(filter)
        .populate(PUBLIC_POPULATE)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      DonationRequest.countDocuments(filter),
    ]);

    res.json({ requests, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Private details page
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const request = await DonationRequest.findById(req.params.id).populate(PUBLIC_POPULATE);
    if (!request) return res.status(404).json({ message: "Donation request not found" });
    res.json({ request });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create Donation Request — blocked users may not create requests (per spec)
router.post("/", requireAuth, requireActive, async (req, res) => {
  try {
    const {
      recipientName,
      recipientDistrict,
      recipientUpazila,
      hospitalName,
      fullAddress,
      bloodGroup,
      donationDate,
      donationTime,
      requestMessage,
    } = req.body;

    if (
      !recipientName ||
      !recipientDistrict ||
      !recipientUpazila ||
      !hospitalName ||
      !fullAddress ||
      !bloodGroup ||
      !donationDate ||
      !donationTime ||
      !requestMessage
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const request = await DonationRequest.create({
      requester: req.user._id,
      recipientName,
      recipientDistrict,
      recipientUpazila,
      hospitalName,
      fullAddress,
      bloodGroup,
      donationDate,
      donationTime,
      requestMessage,
      // status defaults to "pending"
    });

    res.status(201).json({ request });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Edit — owner or admin only
router.put("/:id", requireAuth, async (req, res) => {
  try {
    const request = await DonationRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Donation request not found" });

    const isOwner = String(request.requester) === String(req.user._id);
    if (!isOwner && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized to edit this request" });
    }

    const allowed = [
      "recipientName",
      "recipientDistrict",
      "recipientUpazila",
      "hospitalName",
      "fullAddress",
      "bloodGroup",
      "donationDate",
      "donationTime",
      "requestMessage",
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) request[key] = req.body[key];
    }
    await request.save();
    res.json({ request });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete — owner or admin only
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const request = await DonationRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Donation request not found" });

    const isOwner = String(request.requester) === String(req.user._id);
    if (!isOwner && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized to delete this request" });
    }

    await request.deleteOne();
    res.json({ message: "Donation request deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Donate-confirmation modal: pending -> inprogress, sets the confirming user as donor
router.patch("/:id/donate", requireAuth, requireActive, async (req, res) => {
  try {
    const request = await DonationRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Donation request not found" });
    if (request.status !== "pending") {
      return res.status(400).json({ message: "This request is no longer available" });
    }
    if (String(request.requester) === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot donate to your own request" });
    }

    request.status = "inprogress";
    request.donor = req.user._id;
    await request.save();

    const populated = await request.populate(PUBLIC_POPULATE);
    res.json({ request: populated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Status update: inprogress -> done / canceled.
// Allowed for the requester (owner), admin (full privilege), or volunteer (status-only privilege).
router.patch("/:id/status", requireAuth, async (req, res) => {
  try {
    const { status } = req.body;
    if (!["pending", "inprogress", "done", "canceled"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const request = await DonationRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Donation request not found" });

    const isOwner = String(request.requester) === String(req.user._id);
    const isPrivileged = ["admin", "volunteer"].includes(req.user.role);
    if (!isOwner && !isPrivileged) {
      return res.status(403).json({ message: "Not authorized to update status" });
    }

    request.status = status;
    await request.save();

    const populated = await request.populate(PUBLIC_POPULATE);
    res.json({ request: populated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
