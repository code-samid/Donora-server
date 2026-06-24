import mongoose from "mongoose";

const donationRequestSchema = new mongoose.Schema(
  {
    requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    recipientName: { type: String, required: true },
    recipientDistrict: { type: String, required: true },
    recipientUpazila: { type: String, required: true },
    hospitalName: { type: String, required: true },
    fullAddress: { type: String, required: true },
    bloodGroup: { type: String, required: true },
    donationDate: { type: Date, required: true },
    donationTime: { type: String, required: true },
    requestMessage: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "inprogress", "done", "canceled"],
      default: "pending",
    },
    donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

donationRequestSchema.index({ requester: 1, status: 1 });
donationRequestSchema.index({ status: 1, bloodGroup: 1 });

export default mongoose.model("DonationRequest", donationRequestSchema);
