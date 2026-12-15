import mongoose, { Schema } from "mongoose";

const partner = new Schema({
  name: { type: String, required: true, maxlength: 120 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  contactPerson: { type: String, maxlength: 120, default: "" },
  contactNumber: { type: String, maxlength: 40, default: "" },
  city: { type: String, maxlength: 120, default: "" },
  reference: { type: String, maxlength: 120, default: "" },
  notes: { type: String, maxlength: 2000, default: "" },
  status: { type: String, enum: ["INVITED", "ACTIVE", "SUSPENDED", "DISABLED", "ARCHIVED"], default: "INVITED", index: true },
  description: { type: String, maxlength: 2000, default: "" },
  cuisine: { type: String, maxlength: 300, default: "" },
  website: { type: String, maxlength: 500, default: "" },
  profileStatus: { type: String, enum: ["INCOMPLETE", "SUBMITTED", "UNDER_REVIEW", "VERIFIED", "CHANGES_REQUIRED", "REJECTED"], default: "INCOMPLETE" },
  invitationHash: { type: String, select: false },
  invitationExpiresAt: { type: Date, select: false },
  invitationSentAt: Date,
}, { timestamps: true });
export const RestaurantPartner = mongoose.model("RestaurantPartner", partner);
const member = new Schema({
  restaurant: { type: Schema.Types.ObjectId, ref: "RestaurantPartner", required: true },
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  role: { type: String, enum: ["OWNER", "STAFF"], required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });
member.index({ restaurant: 1, user: 1 }, { unique: true });
member.index({ user: 1, active: 1 });
export const RestaurantPartnerMember = mongoose.model("RestaurantPartnerMember", member);
