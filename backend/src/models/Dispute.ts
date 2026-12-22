import mongoose, { Schema } from "mongoose";

const schema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tournamentId: { type: String, required: true, index: true },
    registrationId: { type: String, required: true },
    teamName: { type: String, default: "" },
    uid: { type: String, required: true, index: true },     // who filed it
    matchRef: { type: String, default: "" },                 // e.g. "Day 2 Match 3"
    message: { type: String, required: true },
    evidence: { type: String, default: "" },                 // screenshot url
    status: { type: String, enum: ["open", "reviewing", "resolved", "rejected"], default: "open", index: true },
    adminReply: { type: String, default: "" },
    handledBy: { type: String, default: "" },
  },
  { timestamps: true },
);
export const DisputeModel = mongoose.model("Dispute", schema);
