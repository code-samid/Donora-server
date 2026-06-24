import mongoose from "mongoose";

const fundingSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: "USD" },
    status: { type: String, enum: ["pending", "succeeded", "failed"], default: "pending" },
    transactionId: { type: String, default: "" },
    stripeSessionId: { type: String, default: "", index: true },
    stripePaymentIntentId: { type: String, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("Funding", fundingSchema);
