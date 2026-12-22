import mongoose, { Schema } from "mongoose";

const schema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    logo: { type: String, default: "" },
    link: { type: String, default: "" },
    tier: { type: String, enum: ["title", "gold", "silver", "partner"], default: "partner" },
    note: { type: String, default: "" },
    active: { type: Boolean, default: true },
    clicks: { type: Number, default: 0 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);
export const SponsorModel = mongoose.model("Sponsor", schema);
