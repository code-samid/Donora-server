import { Router } from "express";
import User from "../models/User.js";
import DonationRequest from "../models/DonationRequest.js";
import Funding from "../models/Funding.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

// 3 featured cards: total donors, total funding, total blood donation requests
router.get("/overview", requireAuth, requireRole("admin", "volunteer"), async (req, res) => {
  try {
    const [totalDonors, totalRequests, fundingAgg, monthlyRequests] = await Promise.all([
      User.countDocuments({ role: "donor" }),
      DonationRequest.countDocuments(),
      Funding.aggregate([
        { $match: { status: "succeeded" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      // Optional task: monthly donation request chart
      DonationRequest.aggregate([
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 12 },
      ]),
    ]);

    res.json({
      totalDonors,
      totalRequests,
      totalFunding: fundingAgg[0]?.total || 0,
      monthlyRequests,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
