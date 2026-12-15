import mongoose, { Schema } from "mongoose";

const ref = (model: string) => ({ type: Schema.Types.ObjectId, ref: model, required: true });
const timestamps = { timestamps: true } as const;

const branch = new Schema({
  name: { type: String, required: true, maxlength: 120 },
  restaurantId: { type: Schema.Types.ObjectId, ref: "RestaurantPartner", index: true },
  address: { type: String, maxlength: 500, default: "" },
  city: { type: String, maxlength: 120, default: "" },
  verified: { type: Boolean, default: false },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  active: { type: Boolean, default: true },
}, timestamps);
export const ExperienceBranch = mongoose.model("ExperienceBranch", branch);

const branchStaff = new Schema({
  branchId: { type: Schema.Types.ObjectId, required: true },
  user: ref("User"),
  active: { type: Boolean, default: true },
}, timestamps);
branchStaff.index({ branchId: 1, user: 1 }, { unique: true });
export const ExperienceBranchStaff = mongoose.model("ExperienceBranchStaff", branchStaff);

const offer = new Schema({
  event: { type: Schema.Types.ObjectId, ref: "ExperienceEvent", index: true },
  branchId: { type: Schema.Types.ObjectId, required: true },
  title: { type: String, required: true, maxlength: 120 },
  terms: { type: Schema.Types.Mixed, required: true },
  active: { type: Boolean, default: true },
}, timestamps);
export const ExperienceOffer = mongoose.model("ExperienceOffer", offer);

const proposal = new Schema({
  activity: ref("ActivityPost"), offer: ref("ExperienceOffer"),
  organizer: ref("User"), branchId: { type: Schema.Types.ObjectId, required: true },
  startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  status: { type: String, enum: ["pending", "confirmed", "cancelled"], default: "pending" },
}, timestamps);
proposal.index({ activity: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["pending", "confirmed"] } } });
export const ExperienceBookingProposal = mongoose.model("ExperienceBookingProposal", proposal);

// Separate records keep the agreed terms and members stable for a booking.
const booking = new Schema({
  activity: ref("ActivityPost"),
  event: { type: Schema.Types.ObjectId, ref: "ExperienceEvent", index: true },
  branchId: { type: Schema.Types.ObjectId, required: true },
  confirmedMembers: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
  membershipRevision: { type: Number, required: true, default: 0, min: 0 },
  startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  terms: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ["confirmed", "cancelled"], default: "confirmed" },
}, timestamps);
booking.index({ activity: 1 }, { unique: true, partialFilterExpression: { status: "confirmed" } });
export const ExperienceBooking = mongoose.model("ExperienceBooking", booking);

const coupon = new Schema({
  booking: { ...ref("ExperienceBooking"), unique: true },
  codeHash: { type: String, required: true, unique: true, select: false },
  validFrom: { type: Date, required: true }, validUntil: { type: Date, required: true },
  status: { type: String, enum: ["GENERATED", "REDEMPTION_PENDING", "REDEEMED", "EXPIRED", "CANCELLED", "REVOKED"], default: "GENERATED" },
  activeRequest: { type: Schema.Types.ObjectId, ref: "ExperienceRedemptionRequest", default: null },
}, timestamps);
export const ExperienceCoupon = mongoose.model("ExperienceCoupon", coupon);

const request = new Schema({
  coupon: ref("ExperienceCoupon"), booking: ref("ExperienceBooking"),
  branchId: { type: Schema.Types.ObjectId, required: true }, staffId: ref("User"),
  eligibleMembers: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
  requiredAttendance: { type: Number, required: true, min: 1 },
  billSnapshot: { type: Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, required: true },
  status: { type: String, enum: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET", "COMPLETED", "EXPIRED", "CANCELLED", "REJECTED"], required: true },
}, timestamps);
request.index({ coupon: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] } } });
export const ExperienceRedemptionRequest = mongoose.model("ExperienceRedemptionRequest", request);

const attendance = new Schema({
  request: ref("ExperienceRedemptionRequest"), member: ref("User"),
  status: { type: String, enum: ["PENDING", "PRESENT_VERIFIED", "FALLBACK_VERIFIED", "ABSENT", "LOCATION_FAILED", "FALLBACK_REQUIRED", "REVOKED"], required: true },
  method: { type: String, enum: ["location", "pin"] },
}, timestamps);
attendance.index({ request: 1, member: 1 }, { unique: true });
export const ExperienceAttendance = mongoose.model("ExperienceAttendance", attendance);

const pin = new Schema({
  request: ref("ExperienceRedemptionRequest"), member: ref("User"), branchId: { type: Schema.Types.ObjectId, required: true },
  digest: { type: String, required: true, select: false }, expiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 }, generations: { type: Number, default: 0 }, usedAt: { type: Date, default: null },
}, timestamps);
pin.index({ request: 1, member: 1 }, { unique: true });
export const ExperienceAttendancePin = mongoose.model("ExperienceAttendancePin", pin);

const redemption = new Schema({
  coupon: { ...ref("ExperienceCoupon"), unique: true },
  request: { ...ref("ExperienceRedemptionRequest"), unique: true },
  booking: ref("ExperienceBooking"), branchId: { type: Schema.Types.ObjectId, required: true },
  staffId: ref("User"), calculation: { type: Schema.Types.Mixed, required: true },
}, timestamps);
export const ExperienceRedemption = mongoose.model("ExperienceRedemption", redemption);

// Admin-created events are separate from member-organized group bookings.
const experienceEvent = new Schema({
  branchId: { type: Schema.Types.ObjectId, required: true },
  restaurantId: { type: Schema.Types.ObjectId, ref: "RestaurantPartner", index: true },
  reviewStatus: { type: String, enum: ["DRAFT", "SUBMITTED", "CHANGES_REQUIRED", "REJECTED", "PUBLISHED"], default: "DRAFT" },
  submissionVersion: { type: Number, default: 0 },
  approvedSubmissionVersion: { type: Number, default: null },
  socialPublicationId: { type: Schema.Types.ObjectId },
  mediaIds: [{ type: Schema.Types.ObjectId, ref: "ExperienceMedia" }],
  offerTerms: { type: Schema.Types.Mixed },
  draftOfferTerms: { type: Schema.Types.Mixed },
  shortDescription: { type: String, maxlength: 240, default: "" },
  experienceType: { type: String, maxlength: 100, default: "" },
  cuisine: { type: String, maxlength: 120, default: "" },
  tags: [{ type: String, maxlength: 60 }],
  highlights: { type: String, maxlength: 500, default: "" },
  offerNotes: { type: String, maxlength: 2000, default: "" },
  partnerTermsAccepted: { type: Boolean, default: false },
  reviewNote: { type: String, maxlength: 2000, default: "" },
  title: { type: String, required: true, maxlength: 120 },
  description: { type: String, required: true, maxlength: 2000 },
  startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  capacity: { type: Number, required: true, min: 1, max: 500 },
  locationLabel: { type: String, maxlength: 120, default: "" },
  sponsored: { type: Boolean, default: false },
  communityIds: [{ type: Schema.Types.ObjectId, ref: "Community" }],
  discountLabel: { type: String, maxlength: 80, default: "" },
  groupMin: { type: Number, min: 1, max: 500 },
  groupMax: { type: Number, min: 1, max: 500 },
  attendees: [{ type: Schema.Types.ObjectId, ref: "User" }],
  discussionSequence: { type: Number, default: 0, select: false },
  hangoutRevision: { type: Number, default: 0, select: false },
  savedBy: [{ type: Schema.Types.ObjectId, ref: "User", select: false }],
  active: { type: Boolean, default: true },
}, timestamps);
experienceEvent.index({ active: 1, startsAt: 1 });
experienceEvent.index({ socialPublicationId: -1 }, { sparse: true });
experienceEvent.index({ communityIds: 1, sponsored: 1, active: 1, startsAt: 1 });
export const ExperienceEvent = mongoose.model("ExperienceEvent", experienceEvent);
const experienceMedia = new Schema({
  branchId: { type: Schema.Types.ObjectId, required: true },
  kind: { type: String, enum: ["photo", "menu", "logo"], required: true },
  bytes: { type: Buffer, select: false }, cloudinaryPublicId: { type: String, select: false },
}, timestamps);
experienceMedia.index({ branchId: 1, kind: 1 });
/** One admin-managed wide image strip shown above the Social feed's restaurant card. */
const experienceBanner = new Schema({
  key: { type: String, unique: true, default: "social" },
  headline: { type: String, maxlength: 80, default: "" },
  bytes: { type: Buffer, select: false }, cloudinaryPublicId: { type: String, select: false },
}, timestamps);
export const ExperienceBanner = mongoose.model("ExperienceBanner", experienceBanner);
export const ExperienceMedia = mongoose.model("ExperienceMedia", experienceMedia);

const eventSubmission = new Schema({
  event: { type: Schema.Types.ObjectId, ref: "ExperienceEvent", required: true },
  restaurant: { type: Schema.Types.ObjectId, ref: "RestaurantPartner", required: true },
  version: { type: Number, required: true }, snapshot: { type: Schema.Types.Mixed, required: true, immutable: true },
  submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
eventSubmission.index({ event: 1, version: 1 }, { unique: true });
export const ExperienceEventSubmission = mongoose.model("ExperienceEventSubmission", eventSubmission);

const experienceDiscussionMessage = new Schema({
  event: { type: Schema.Types.ObjectId, ref: "ExperienceEvent", required: true },
  sender: ref("User"),
  sequence: { type: Number, required: true },
  text: { type: String, required: true, maxlength: 2000 },
  clientId: { type: String, required: true, maxlength: 80 },
}, timestamps);
experienceDiscussionMessage.index({ event: 1, sequence: -1 }, { unique: true });
experienceDiscussionMessage.index({ event: 1, sender: 1, clientId: 1 }, { unique: true });
export const ExperienceDiscussionMessage = mongoose.model("ExperienceDiscussionMessage", experienceDiscussionMessage);
