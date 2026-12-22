import { Schema, model } from "mongoose";

const registrationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tournamentId: { type: String, required: true },
    teamName: { type: String },
    teamLogo: { type: String },
    group: { type: String, required: true },
    whatsapp: { type: String, required: true },
    receiptImage: { type: String, required: false },
    transactionId: { type: String, required: false },
    paymentMethod: {
      type: String,
      enum: ["manual", "wallet"],
      default: "manual",
    },
    entryFee: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "waitlist"],
      default: "pending",
    },
    members: [
      {
        uid: { type: String, required: true },
        inGameName: { type: String, required: true },
        picture: { type: String },
      },
    ],
    kills: { type: Number, default: 0 },
    chickenDinner: { type: Number, default: 0 },
    totalPoints: { type: Number, default: 0 },
    rank: { type: Number, default: 0 },
    slotNumber: { type: Number, default: null },
    // tournament stage this team is currently in (1 = first stage); admin moves qualified teams up
    stage: { type: Number, default: 1 },
    // where the team says it will land, per map: { Erangel: {x, y}, ... } (0..1 of the map picture)
    drops: { type: Schema.Types.Mixed, default: {} },
    // referral: uid of the player whose code was used, and whether the reward for it was already given
    referredBy: { type: String, default: "" },
    referralRewarded: { type: Boolean, default: false },
    approvalNotified: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const RegistrationModel = model("Registration", registrationSchema);
