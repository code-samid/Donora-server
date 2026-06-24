import { Router } from "express";
import Stripe from "stripe";
import Funding from "../models/Funding.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY not configured");
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

// POST /api/funding/create-checkout-session
router.post("/create-checkout-session", requireAuth, async (req, res) => {
  try {
    const stripe = getStripe();
    const { amount } = req.body;
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount < 1)
      return res.status(400).json({ message: "Enter a valid amount (minimum $1)" });

    const funding = await Funding.create({
      user: req.user._id,
      amount: numericAmount,
      status: "pending",
    });

    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: req.user.email,
      line_items: [
        {
          price_data: {
            currency: "usd",
            unit_amount: Math.round(numericAmount * 100),
            product_data: { name: "Donora contribution", description: "Supporting the blood donor network" },
          },
          quantity: 1,
        },
      ],
      metadata: { fundingId: String(funding._id), userId: String(req.user._id) },
      success_url: `${clientUrl}/dashboard/funding/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/dashboard/funding?canceled=true`,
    });

    funding.stripeSessionId = session.id;
    await funding.save();

    res.json({ url: session.url });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/funding/webhook  (raw body)
router.post("/webhook", async (req, res) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  let event;

  try {
    if (webhookSecret) {
      const stripe = getStripe();
      const sig = req.headers["stripe-signature"];
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } else {
      // Dev fallback: no secret set, just parse the JSON body directly
      event = JSON.parse(req.body.toString());
    }
  } catch (err) {
    console.error("Webhook error:", err.message);
    return res.status(400).json({ message: err.message });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const { fundingId } = session.metadata || {};
    if (fundingId) {
      await Funding.findByIdAndUpdate(fundingId, {
        status: "succeeded",
        stripeSessionId: session.id,
        stripePaymentIntentId: session.payment_intent || "",
      });
    }
  }

  res.json({ received: true });
});

// GET /api/funding/session/:sessionId — FundingSuccess page polls this
router.get("/session/:sessionId", requireAuth, async (req, res) => {
  try {
    const funding = await Funding.findOne({ stripeSessionId: req.params.sessionId }).populate("user", "name email");
    if (!funding) return res.status(404).json({ message: "Session not found" });
    res.json({ funding });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/funding — tabular list of all succeeded fundings
router.get("/", requireAuth, async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const [fundings, total, totalAmountAgg] = await Promise.all([
      Funding.find({ status: "succeeded" })
        .populate("user", "name email avatar")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Funding.countDocuments({ status: "succeeded" }),
      Funding.aggregate([{ $match: { status: "succeeded" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    ]);

    res.json({
      fundings,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      totalAmount: totalAmountAgg[0]?.total || 0,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
