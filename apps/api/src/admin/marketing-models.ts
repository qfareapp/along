import mongoose, { Schema } from "mongoose";

const creator = new Schema({
  name: { type: String, required: true, maxlength: 100 },
  instagram: { type: String, required: true, unique: true, immutable: false },
  email: String, phone: String, city: String, category: String, language: String,
  medianViews: Number, averageViews: Number, audienceLocation: String,
  kolkataAudiencePercent: Number, status: { type: String, enum: ["active", "inactive", "archived"], default: "active" },
  notes: String, onboardedAt: { type: Date, default: Date.now },
}, { timestamps: true });
creator.index({ status: 1, createdAt: -1 });
export const MarketingCreator = mongoose.model("MarketingCreator", creator);

const campaign = new Schema({
  name: { type: String, required: true }, description: String,
  type: { type: String, required: true }, objective: { type: String, required: true },
  city: String, audience: String, startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  budgetPaise: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["draft", "active", "paused", "completed", "cancelled"], default: "draft" },
  instructions: String, deliverables: String, notes: String,
}, { timestamps: true });
campaign.index({ status: 1, startsAt: -1 });
export const MarketingCampaign = mongoose.model("MarketingCampaign", campaign);

export const collaborationStatuses = ["enquiry_received", "under_negotiation", "confirmed", "tracking_link_generated", "content_awaited", "content_submitted", "content_approved", "campaign_live", "under_evaluation", "payment_pending", "payment_approved", "payment_completed", "campaign_closed", "rejected", "cancelled"] as const;
const collaboration = new Schema({
  creator: { type: Schema.Types.ObjectId, ref: "MarketingCreator", required: true },
  campaign: { type: Schema.Types.ObjectId, ref: "MarketingCampaign", required: true },
  status: { type: String, enum: collaborationStatuses, default: "enquiry_received", required: true },
  terms: Schema.Types.Mixed, termsConfirmedAt: Date,
  statusHistory: [{ status: String, admin: { type: Schema.Types.ObjectId, ref: "User" }, at: Date, reason: String }],
}, { timestamps: true });
collaboration.index({ creator: 1, campaign: 1 }, { unique: true });
collaboration.index({ campaign: 1, status: 1 });
export const MarketingCollaboration = mongoose.model("MarketingCollaboration", collaboration);

const marketingContent = new Schema({
  collaboration: { type: Schema.Types.ObjectId, ref: "MarketingCollaboration", required: true, index: true },
  type: { type: String, enum: ["reel", "story", "post", "other"], required: true },
  url: { type: String, required: true }, description: String,
  submittedAt: Date, approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  publishedAt: Date, measurementStartsAt: Date, measurementEndsAt: Date,
  notes: String,
}, { timestamps: true });
export const MarketingContent = mongoose.model("MarketingContent", marketingContent);
const performanceSnapshot = new Schema({
  content: { type: Schema.Types.ObjectId, ref: "MarketingContent", required: true },
  collaboration: { type: Schema.Types.ObjectId, ref: "MarketingCollaboration", required: true },
  label: { type: String, enum: ["day_7", "day_15", "day_30", "custom"], required: true },
  measuredAt: { type: Date, required: true }, verifiedViews: { type: Number, required: true },
  organicViews: Number, boostedViews: Number, reached: Number, likes: Number, comments: Number, shares: Number, saves: Number,
  notes: String, recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
performanceSnapshot.index({ collaboration: 1, content: 1, measuredAt: -1 });
export const MarketingPerformanceSnapshot = mongoose.model("MarketingPerformanceSnapshot", performanceSnapshot);
const marketingEvidence = new Schema({
  content: { type: Schema.Types.ObjectId, ref: "MarketingContent", required: true, index: true },
  bytes: { type: Buffer, select: false }, cloudinaryPublicId: { type: String, select: false },
  uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
export const MarketingEvidence = mongoose.model("MarketingEvidence", marketingEvidence);
const marketingSettings = new Schema({
 key: { type: String, unique: true, required: true },
 fixedPaise: { type: Number, required: true }, viewsRatePerThousandPaise: { type: Number, required: true }, clickRatePaise: { type: Number, required: true },
 viewsCapPaise: { type: Number, required: true }, clickCapPaise: { type: Number, required: true }, totalCapPaise: { type: Number, required: true },
 measurementDays: { type: Number, required: true }, linkValidityDays: { type: Number, required: true }, deduplicationHours: { type: Number, required: true },
 trafficRetentionDays: { type: Number, required: true }, defaultBudgetPaise: { type: Number, required: true },
}, { timestamps: true });
export const MarketingSettings = mongoose.model("MarketingSettings", marketingSettings);
const marketingLink = new Schema({
  token: { type: String, required: true, unique: true, immutable: true },
  collaboration: { type: Schema.Types.ObjectId, ref: "MarketingCollaboration", required: true, index: true },
  creator: { type: Schema.Types.ObjectId, ref: "MarketingCreator", required: true },
  campaign: { type: Schema.Types.ObjectId, ref: "MarketingCampaign", required: true },
  placement: { type: String, enum: ["universal", "instagram_bio", "instagram_story", "instagram_dm", "whatsapp", "qr_code", "other"], required: true },
  active: { type: Boolean, default: true }, expiresAt: Date,
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
marketingLink.index({ collaboration: 1, placement: 1 }, { unique: true, partialFilterExpression: { placement: "universal" } });
export const MarketingLink = mongoose.model("MarketingLink", marketingLink);
const marketingClick = new Schema({
  link: { type: Schema.Types.ObjectId, ref: "MarketingLink", required: true },
  collaboration: { type: Schema.Types.ObjectId, ref: "MarketingCollaboration", required: true },
  creator: { type: Schema.Types.ObjectId, ref: "MarketingCreator", required: true },
  campaign: { type: Schema.Types.ObjectId, ref: "MarketingCampaign", required: true },
  placement: String, device: String, browser: String, referrerHost: String,
  destination: String, bot: Boolean,
  // No IP, device fingerprint or claim of uniqueness is stored.
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
marketingClick.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
marketingClick.index({ link: 1, createdAt: -1 });
marketingClick.index({ collaboration: 1, createdAt: -1 });
export const MarketingClick = mongoose.model("MarketingClick", marketingClick);

const application = new Schema({
  name: { type: String, required: true, maxlength: 100 },
  instagram: { type: String, required: true, maxlength: 30 },
  email: { type: String, required: true, maxlength: 254 },
  city: { type: String, required: true, maxlength: 100 },
  category: { type: String, required: true },
  message: { type: String, maxlength: 2000, default: "" },
  termsVersion: { type: String, required: true },
  termsAcceptedAt: { type: Date, required: true },
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending", required: true },
  reviewedAt: Date, reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  reviewReason: String, creator: { type: Schema.Types.ObjectId, ref: "MarketingCreator" },
}, { timestamps: true });
application.index({ status: 1, createdAt: -1 });
application.index({ instagram: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });
export const MarketingApplication = mongoose.model("MarketingApplication", application);
