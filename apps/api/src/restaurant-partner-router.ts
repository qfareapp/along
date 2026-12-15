import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Router } from "express";
import multer from "multer";
import { compressPhoto } from "./compress-photo.js";
import { storePhoto, deleteCloudinaryPhoto, readCloudinaryPhoto } from "./photos.js";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { authenticate, requestMember, type AuthedRequest } from "./auth.js";
import { config } from "./config.js";
import { User } from "./models.js";
import { AuditLog } from "./admin/models.js";
import { RestaurantPartner, RestaurantPartnerMember } from "./restaurant-partner-models.js";
import { ExperienceBranch, ExperienceEvent, ExperienceEventSubmission, ExperienceMedia } from "./experience-models.js";
import { rateLimitMessage } from "./rate-limits.js";

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
export const invitationDigest = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
export function restaurantPartnerRouter() {
  const router = Router();
  router.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); if (!config.RESTAURANT_PARTNERS_ENABLED) { res.status(404).json({ error: { message: "Not available." } }); return; } next(); });
  router.post("/activate", rateLimit({ windowMs: 15 * 60000, limit: 20, message: rateLimitMessage }), async (req, res) => {
    const body = z.object({ token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/), password: z.string().min(12).max(72).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/).optional() }).strict().parse(req.body);
    const hash = invitationDigest(body.token);
    const partner = await RestaurantPartner.findOne({ status: "INVITED", invitationHash: hash, invitationExpiresAt: { $gt: new Date() } }).select("+invitationHash +invitationExpiresAt").lean();
    if (!partner) throw fail(400, "Invitation is invalid or expired. Ask Along to resend it.");
    const existing = await User.findOne({ email: partner.email }).lean();
    const signedIn = await requestMember(req);
    if (existing && (!signedIn || String(signedIn._id) !== String(existing._id) || !signedIn.emailVerified || signedIn.adminRole)) throw fail(403, "Sign in to the existing verified Along account for this email to accept the invitation.");
    if (!existing && !body.password) throw fail(400, "Create a password of at least 12 characters with uppercase, lowercase and a number.");
    const passwordHash = !existing ? await bcrypt.hash(body.password!, 12) : null;
    await mongoose.connection.transaction(async (session) => {
      const activated = await RestaurantPartner.findOneAndUpdate({ _id: partner._id, status: "INVITED", invitationHash: hash, invitationExpiresAt: { $gt: new Date() } }, { $set: { status: "ACTIVE" }, $unset: { invitationHash: 1, invitationExpiresAt: 1 } }, { new: true, session });
      if (!activated) throw fail(409, "Invitation has already been used or expired.");
      let userId = existing?._id;
      if (!userId) {
        const [user] = await User.create([{ email: partner.email, name: partner.name.slice(0, 60), passwordHash, emailVerified: true, businessOnly: true }], { session });
        userId = user!._id;
      }
      await RestaurantPartnerMember.create([{ restaurant: partner._id, user: userId, role: "OWNER", active: true }], { session });
      await AuditLog.create([{ action: "restaurant.activated", targetType: "RestaurantPartner", targetId: String(partner._id), metadata: { actorId: String(userId), actorRole: "RESTAURANT_OWNER" } }], { session });
    });
    res.json({ data: { activated: true, message: "Account activated. Sign in to continue." } });
  });
  router.use(authenticate);
  router.get("/config", async (_req, res) => res.json({ data: { termsUrl: config.RESTAURANT_PARTNER_TERMS_URL ?? null, termsVersion: config.RESTAURANT_PARTNER_TERMS_VERSION ?? null, testTerms: config.NODE_ENV !== "production" && !!config.RESTAURANT_PARTNER_TERMS_VERSION?.startsWith("draft-") } }));
  router.get("/me", async (req: AuthedRequest, res) => {
    const memberships = await RestaurantPartnerMember.find({ user: req.userId, active: true }).select("restaurant role").lean();
    const partners = await RestaurantPartner.find({ _id: { $in: memberships.map((row) => row.restaurant) }, status: "ACTIVE" }).select("name status profileStatus").lean();
    res.json({ data: partners.map((partner) => ({ id: String(partner._id), name: partner.name, profileStatus: partner.profileStatus, role: memberships.find((row) => String(row.restaurant) === String(partner._id))?.role })) });
  });
  const resourceId = z.string().regex(/^[a-f\d]{24}$/i);
  async function owned(userId: string, partnerId: string) {
    const member = await RestaurantPartnerMember.exists({ restaurant: partnerId, user: userId, active: true, role: "OWNER" });
    const partner = member && await RestaurantPartner.findOne({ _id: partnerId, status: "ACTIVE" });
    if (!partner) throw fail(404, "Restaurant unavailable.");
    return partner;
  }
  router.get("/restaurants/:partnerId/profile", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId));
    const branches = await ExperienceBranch.find({ restaurantId: partner._id }).select("name address city latitude longitude verified active").lean();
    res.json({ data: { id: String(partner._id), name: partner.name, description: partner.description, cuisine: partner.cuisine, city: partner.city, website: partner.website, contactNumber: partner.contactNumber, profileStatus: partner.profileStatus, branches } });
  });
  router.patch("/restaurants/:partnerId/profile", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId));
    if (!["INCOMPLETE", "CHANGES_REQUIRED"].includes(partner.profileStatus)) throw fail(409, "This profile is under review or verified. Contact Along to change it.");
    const body = z.object({ description: z.string().trim().max(2000), cuisine: z.string().trim().max(300), city: z.string().trim().max(120), website: z.union([z.literal(""), z.url().refine((url) => url.startsWith("https://"))]), contactNumber: z.string().trim().max(40) }).strict().parse(req.body);
    const updated = await RestaurantPartner.updateOne({ _id: partner._id, status: "ACTIVE", profileStatus: { $in: ["INCOMPLETE", "CHANGES_REQUIRED"] } }, { $set: body });
    if (!updated.matchedCount) throw fail(409, "Profile is not editable.");
    res.json({ data: { saved: true } });
  });
  router.post("/restaurants/:partnerId/branches", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId));
    if (!["INCOMPLETE", "CHANGES_REQUIRED"].includes(partner.profileStatus)) throw fail(409, "This profile is under review or verified. Contact Along to change it.");
    const body = z.object({ name: z.string().trim().min(2).max(120), address: z.string().trim().min(5).max(500), city: z.string().trim().min(2).max(120), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).strict().parse(req.body);
    let branchId = "";
    await mongoose.connection.transaction(async (session) => {
      const current = await RestaurantPartner.findOneAndUpdate({ _id: partner._id, status: "ACTIVE", profileStatus: { $in: ["INCOMPLETE", "CHANGES_REQUIRED"] } }, { $set: { updatedAt: new Date() } }, { new: true, session });
      if (!current) throw fail(409, "Profile is not editable.");
      const [branch] = await ExperienceBranch.create([{ ...body, restaurantId: partner._id, verified: false }], { session }); branchId = String(branch._id);
    });
    res.status(201).json({ data: { id: branchId } });
  });
  router.post("/restaurants/:partnerId/profile/submit", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body); const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId));
    await mongoose.connection.transaction(async (session) => {
      const current = await RestaurantPartner.findOneAndUpdate({ _id: partner._id, status: "ACTIVE", profileStatus: { $in: ["INCOMPLETE", "CHANGES_REQUIRED"] }, description: { $nin: ["", null] }, cuisine: { $nin: ["", null] }, city: { $nin: ["", null] } }, { $set: { profileStatus: "SUBMITTED" } }, { new: true, session });
      if (!current) throw fail(409, "Complete the restaurant description, cuisine and city, and ensure the profile is editable.");
      if (!(await ExperienceBranch.exists({ restaurantId: partner._id, active: true }).session(session))) throw fail(400, "Add a branch before submitting.");
      await AuditLog.create([{ action: "restaurant.profile_submitted", targetType: "RestaurantPartner", targetId: String(partner._id), metadata: { actorId: req.userId, actorRole: "RESTAURANT_OWNER" } }], { session });
    });
    res.json({ data: { status: "SUBMITTED" } });
  });
  router.get("/restaurants/:partnerId/branches/:branchId/media", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId)), branchId = resourceId.parse(req.params.branchId);
    if (!(await ExperienceBranch.exists({ _id: branchId, restaurantId: partner._id, active: true }))) throw fail(404, "Branch unavailable.");
    const items = await ExperienceMedia.find({ branchId }).select("kind createdAt").sort({ createdAt: -1, _id: -1 }).lean();
    res.json({ data: items.map(item => ({ id: String(item._id), kind: item.kind })) });
  });
  router.get("/restaurants/:partnerId/branches/:branchId/media/:mediaId", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId)), branchId = resourceId.parse(req.params.branchId), mediaId = resourceId.parse(req.params.mediaId);
    if (!(await ExperienceBranch.exists({ _id: branchId, restaurantId: partner._id, active: true }))) throw fail(404, "Branch unavailable.");
    const item = await ExperienceMedia.findOne({ _id: mediaId, branchId }).select("+bytes +cloudinaryPublicId").lean();
    const bytes = item && (item.cloudinaryPublicId ? await readCloudinaryPhoto(item.cloudinaryPublicId) : item.bytes);
    if (!bytes) throw fail(404, "Image unavailable.");
    res.type("image/jpeg").send(bytes);
  });
  router.post("/restaurants/:partnerId/branches/:branchId/media", multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1 } }).single("file"), async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId)), branchId = resourceId.parse(req.params.branchId);
    const body = z.object({ kind: z.enum(["photo", "menu", "logo"]) }).strict().parse(req.body);
    if (!(await ExperienceBranch.exists({ _id: branchId, restaurantId: partner._id, active: true }))) throw fail(404, "Branch unavailable.");
    if (!req.file || !["image/jpeg", "image/png", "image/webp"].includes(req.file.mimetype)) throw fail(400, "Choose a JPEG, PNG or WebP image.");
    if (await ExperienceMedia.countDocuments({ branchId, kind: body.kind }) >= 5) throw fail(400, "A maximum of five images per type is allowed.");
    let bytes: Buffer; try { bytes = await compressPhoto(req.file.buffer); } catch { throw fail(400, "Image could not be processed."); }
    const stored = await storePhoto(bytes, `experiences/${branchId}`);
    try { const media = await ExperienceMedia.create({ branchId, kind: body.kind, ...stored }); res.status(201).json({ data: { id: String(media._id) } }); }
    catch (error) { if (stored.cloudinaryPublicId) await deleteCloudinaryPhoto(stored.cloudinaryPublicId).catch(() => {}); throw error; }
  });
  router.get("/restaurants/:partnerId/experiences", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId));
    const events = await ExperienceEvent.find({ restaurantId: partner._id }).select("title description branchId startsAt endsAt capacity locationLabel discountLabel groupMin groupMax mediaIds shortDescription experienceType cuisine tags highlights offerNotes draftOfferTerms reviewStatus reviewNote submissionVersion active").sort({ updatedAt: -1 }).limit(100).lean();
    res.json({ data: events });
  });
  router.post("/restaurants/:partnerId/experiences", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId));
    const body = z.object({ branchId: resourceId, title: z.string().trim().min(2).max(120), description: z.string().trim().min(2).max(2000), startsAt: z.iso.datetime(), endsAt: z.iso.datetime(), capacity: z.number().int().min(1).max(500), locationLabel: z.string().trim().max(120).default(""), discountLabel: z.string().trim().max(80).default(""), groupMin: z.number().int().min(1).max(500).default(3), groupMax: z.number().int().min(1).max(500).default(6) }).strict().parse(req.body);
    if (new Date(body.startsAt) <= new Date() || new Date(body.endsAt) <= new Date(body.startsAt)) throw fail(400, "Choose a future start and later end time.");
    if (body.groupMin > body.groupMax) throw fail(400, "Minimum group size cannot exceed maximum.");
    if (!(await ExperienceBranch.exists({ _id: body.branchId, restaurantId: partner._id, active: true }))) throw fail(404, "Branch unavailable.");
    const event = await ExperienceEvent.create({ ...body, restaurantId: partner._id, active: false, sponsored: true, reviewStatus: "DRAFT" });
    await AuditLog.create({ action: "experience.draft_created", targetType: "ExperienceEvent", targetId: String(event._id), metadata: { actorId: req.userId, actorRole: "RESTAURANT_OWNER", restaurantId: String(partner._id) } });
    res.status(201).json({ data: { id: String(event._id), status: event.reviewStatus } });
  });
  router.patch("/restaurants/:partnerId/experiences/:eventId/draft", async (req: AuthedRequest, res) => {
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId)), eventId = resourceId.parse(req.params.eventId);
    const body = z.object({ title: z.string().trim().min(2).max(120), description: z.string().trim().min(2).max(2000), startsAt: z.iso.datetime(), endsAt: z.iso.datetime(), capacity: z.number().int().min(1).max(500), locationLabel: z.string().trim().max(120), discountLabel: z.string().trim().max(80), groupMin: z.number().int().min(1).max(100).optional(), groupMax: z.number().int().min(1).max(100).optional(), mediaIds: z.array(resourceId).max(15).optional(), shortDescription: z.string().trim().max(240).optional(), experienceType: z.string().trim().max(100).optional(), cuisine: z.string().trim().max(120).optional(), tags: z.array(z.string().trim().min(1).max(60)).max(10).optional(), highlights: z.string().trim().max(500).optional(), offerNotes: z.string().trim().max(2000).optional(), draftOfferTerms: z.object({minimumAttendance:z.number().int().min(1).max(100),requireAll:z.boolean(),discountBasisPoints:z.number().int().min(0).max(10000),minimumMinor:z.number().int().nonnegative().optional(),capMinor:z.number().int().nonnegative().optional()}).strict().optional() }).strict().parse(req.body);
    if (new Date(body.startsAt) <= new Date() || new Date(body.endsAt) <= new Date(body.startsAt)) throw fail(400, "Choose a future start and later end time.");
    const event = await ExperienceEvent.findOne({ _id: eventId, restaurantId: partner._id, active: false, reviewStatus: { $in: ["DRAFT", "CHANGES_REQUIRED"] } }).select("branchId groupMin groupMax").lean();
    if (!event) throw fail(409, "This event is not editable.");
    if ((body.groupMin ?? event.groupMin ?? 1) > (body.groupMax ?? event.groupMax ?? 100)) throw fail(400, "Minimum group size cannot exceed maximum.");
    if (body.mediaIds && (new Set(body.mediaIds).size !== body.mediaIds.length || await ExperienceMedia.countDocuments({ _id: { $in: body.mediaIds }, branchId: event.branchId }) !== body.mediaIds.length)) throw fail(400, "Choose images belonging to this branch.");
    const result = await ExperienceEvent.updateOne({ _id: eventId, restaurantId: partner._id, active: false, reviewStatus: { $in: ["DRAFT", "CHANGES_REQUIRED"] } }, { $set: body });
    if (!result.matchedCount) throw fail(409, "This event is not editable.");
    res.json({ data: { saved: true } });
  });
  router.post("/restaurants/:partnerId/experiences/:eventId/submit", async (req: AuthedRequest, res) => {
    if (!config.RESTAURANT_PARTNER_TERMS_URL || !config.RESTAURANT_PARTNER_TERMS_VERSION) throw fail(503, "Partner terms are not configured. Contact Along support.");
    if (config.NODE_ENV === "production" && config.RESTAURANT_PARTNER_TERMS_VERSION.startsWith("draft-")) throw fail(503, "Draft partner terms cannot be used in production.");
    const body = z.object({ partnerTermsAccepted: z.literal(true), partnerTermsVersion: z.string().min(1).max(120), offerTerms: z.object({ minimumAttendance: z.number().int().min(1).max(500), requireAll: z.boolean(), discountBasisPoints: z.number().int().min(0).max(10000), minimumMinor: z.number().int().nonnegative().optional(), capMinor: z.number().int().nonnegative().optional() }).strict() }).strict().parse(req.body);
    if (body.partnerTermsVersion !== config.RESTAURANT_PARTNER_TERMS_VERSION) throw fail(409, "Partner terms have changed. Refresh and review the current version before submitting.");
    const offerTerms = { ...body.offerTerms, commissionBasisPoints: 0, radiusMeters: 100, maxAccuracyMeters: 100, maxAgeMs: 120000, approvalMs: 300000, allowFallback: false };
    const partner = await owned(req.userId!, resourceId.parse(req.params.partnerId)), eventId = resourceId.parse(req.params.eventId);
    if (partner.profileStatus !== "VERIFIED") throw fail(409, "Along must verify your restaurant profile before submission.");
    await mongoose.connection.transaction(async (session) => {
      const event = await ExperienceEvent.findOneAndUpdate({ _id: eventId, restaurantId: partner._id, active: false, reviewStatus: { $in: ["DRAFT", "CHANGES_REQUIRED"] }, startsAt: { $gt: new Date() } }, { $set: { reviewStatus: "SUBMITTED", offerTerms, partnerTermsAccepted: true, discountLabel: `${body.offerTerms.discountBasisPoints / 100}% off` }, $inc: { submissionVersion: 1 } }, { new: true, session });
      if (!event || !(await ExperienceBranch.exists({ _id: event.branchId, restaurantId: partner._id, active: true, verified: true }).session(session))) throw fail(409, "Draft or verified branch unavailable.");
      if (body.offerTerms.minimumAttendance > (event.groupMax ?? 0)) throw fail(400, "Minimum attendance cannot exceed the maximum group size.");
      const media = await ExperienceMedia.find({ branchId: event.branchId, ...(event.mediaIds.length ? { _id: { $in: event.mediaIds } } : {}) }).select("_id kind").sort({ createdAt: -1 }).session(session).lean();
      if (!media.some((item) => item.kind === "photo")) throw fail(400, "Add a restaurant cover photo before submitting.");
      event.mediaIds = media.map((item) => item._id); await event.save({ session });
      await ExperienceEventSubmission.create([{ event: event._id, restaurant: partner._id, version: event.submissionVersion, submittedBy: req.userId, snapshot: { title: event.title, description: event.description, shortDescription: event.shortDescription, experienceType: event.experienceType, cuisine: event.cuisine, tags: event.tags, highlights: event.highlights, offerNotes: event.offerNotes, startsAt: event.startsAt, endsAt: event.endsAt, capacity: event.capacity, branchId: event.branchId, locationLabel: event.locationLabel, discountLabel: event.discountLabel, offerTerms, partnerTermsVersion: config.RESTAURANT_PARTNER_TERMS_VERSION, groupMin: event.groupMin, groupMax: event.groupMax, mediaIds: event.mediaIds } }], { session });
      await AuditLog.create([{ action: "experience.submitted", targetType: "ExperienceEvent", targetId: String(event._id), metadata: { actorId: req.userId, actorRole: "RESTAURANT_OWNER", restaurantId: String(partner._id), version: event.submissionVersion } }], { session });
    });
    res.json({ data: { status: "SUBMITTED" } });
  });
  return router;
}
