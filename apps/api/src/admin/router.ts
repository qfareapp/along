import crypto from "node:crypto";
import { Community } from "../community-models.js";
import { RestaurantPartner } from "../restaurant-partner-models.js";
import { preparePartnerInvitation, sendPartnerInvitation } from "../restaurant-partner-invitation.js";
import multer from "multer";
import { compressPhoto, compressBanner } from "../compress-photo.js";
import { storePhoto, deleteCloudinaryPhoto, readCloudinaryPhoto } from "../photos.js";
import { runtimeStatus } from "../runtime-status.js";
import { emailConfigured } from "../email.js";
import { ClientDiagnostic, requestMetrics } from "../observability.js";
import type { Session as AdminSessionDto } from "../../../../packages/shared-types/admin.js";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose, { type ClientSession } from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { completion, onboardingAnalytics } from "../onboarding.js";
import {
  User,
  Profile,
  Activity,
  Category,
  Report,
  Match,
  Conversation,
  RefreshSession,
  Message,
} from "../models.js";
import { PlanGroup, PlanGroupMessage } from "../plan-group-models.js";
import { queueAsset } from "../account-deletion.js";
import { digest } from "../auth.js";
import {
  AdminRole,
  AdminEmailCredential,
  AdminSession,
  AuditLog,
  Verification,
  PlatformSetting,
  SupportTicket,
  CMSContent,
} from "./models.js";
import {
  adminAuth,
  adminCookie,
  audit,
  cookieOptions,
  decryptSecret,
  fail,
  permit,
  requireOrigin,
  totpFor,
  environmentCredentialVersion,
  type AdminRequest,
} from "./security.js";
import { strongPassword } from "./provision.js";
import { socialAdminRouter } from "./social.js";
import { playAdminRouter } from "./play.js";
import { airportAdminRouter } from "./airports.js";
import { communityAdminRouter } from "./communities.js";
import { adminEmailPasswordRouter } from "./email-password.js";
import { marketingAdminRouter } from "./marketing.js";
import { config } from "../config.js";
import { ExperienceBanner, ExperienceBranch, ExperienceBranchStaff, ExperienceOffer, ExperienceEvent, ExperienceMedia, ExperienceEventSubmission } from "../experience-models.js";
import { termsSchema as experienceTerms } from "../experience-redemption-service.js";
import {
  ensureEnvironmentAdmin,
  matchesEnvironmentCredentials,
} from "./environment.js";

const id = (value: unknown) => {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value))
    throw fail(400, "Invalid resource ID.");
  return value;
};
const reasonInput = z
  .string()
  .trim()
  .min(10, "Provide an actionable reason of at least 10 characters.")
  .max(1500);
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).default(""),
});
const userFields =
  "name email status emailVerified identityVerified restrictions adminRole createdAt lastActiveAt";
async function atomic<T>(
  req: AdminRequest,
  action: string,
  entity: string,
  target: string,
  reason: string,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return (await session.withTransaction(async () => {
      const result = await work(session);
      await AuditLog.create(
        [
          {
            admin: req.admin!.id,
            action,
            targetType: entity,
            targetId: target,
            reason,
            requestId: req.requestId,
            outcome: "success",
          },
        ],
        { session },
      );
      return result;
    })) as T;
  } finally {
    await session.endSession();
  }
}
export function adminRouter() {
  const router = Router();
  router.use((req: AdminRequest, res, next) => {
    req.requestId = crypto.randomUUID();
    res.setHeader("X-Request-Id", req.requestId);
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/auth/config", (_req, res) =>
    res.json({
      data: {
        mode: config.ADMIN_AUTH_MODE,
        mfaRequired: config.ADMIN_AUTH_MODE === "mfa",
      },
    }),
  );
  router.use("/auth/email-password", adminEmailPasswordRouter());
  router.post(
    "/auth/login",
    requireOrigin,
    rateLimit({ windowMs: 15 * 60000, limit: 20 }),
    async (req: AdminRequest, res) => {
      const body = z
        .object({
          email: z
            .email()
            .max(254)
            .transform((v) => v.toLowerCase()),
          password: z.string().min(1).max(72),
          code: z.string().trim().min(6).max(48).optional(),
        })
        .parse(req.body);
      const environmentMode = config.ADMIN_AUTH_MODE === "env";
      let user = await User.findOne({
        email: environmentMode ? config.ADMIN_EMAIL : body.email,
        adminRole: { $ne: null },
      }).select(
        "+passwordHash +mfaSecretEncrypted +recoveryHashes +failedAdminLogins +adminLockedUntil +mfaLastStep",
      );
      const fallback =
        "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxbzIhq75YQds5lzR2yVw0qcD1m";
      const emailCredential = environmentMode
        ? await AdminEmailCredential.findOne({ email: config.ADMIN_EMAIL }).select("+passwordHash").lean()
        : null;
      const passwordOk = environmentMode
        ? emailCredential
          ? body.email === config.ADMIN_EMAIL && !!user && String(emailCredential.user) === String(user._id) && await bcrypt.compare(body.password, emailCredential.passwordHash)
          : !(config.ADMIN_EMAIL_PASSWORD_ENABLED && (config.ADMIN_EMAIL_PASSWORD_TARGET ?? config.ADMIN_EMAIL) === config.ADMIN_EMAIL) && matchesEnvironmentCredentials(body.email, body.password)
        : await bcrypt.compare(body.password, user?.passwordHash ?? fallback);
      if (environmentMode && passwordOk && !user && !emailCredential)
        user = await ensureEnvironmentAdmin();
      const allowed =
        user?.status === "active" &&
        (!user.adminLockedUntil || user.adminLockedUntil < new Date());
      let mfaOk = environmentMode && passwordOk;
      if (
        !environmentMode &&
        user &&
        passwordOk &&
        allowed &&
        user.mfaSecretEncrypted &&
        body.code
      ) {
        if (/^\d{6}$/.test(body.code)) {
          const delta = totpFor(
            decryptSecret(user.mfaSecretEncrypted),
          ).validate({ token: body.code, window: 1 });
          const step = Math.floor(Date.now() / 30000) + (delta ?? 0);
          if (delta !== null)
            mfaOk = !!(await User.findOneAndUpdate(
              {
                _id: user._id,
                $or: [
                  { mfaLastStep: { $lt: step } },
                  { mfaLastStep: { $exists: false } },
                ],
              },
              { mfaLastStep: step },
            ));
        } else
          mfaOk = !!(await User.findOneAndUpdate(
            { _id: user._id, recoveryHashes: digest(body.code) },
            { $pull: { recoveryHashes: digest(body.code) } },
          ));
      }
      if (!user || !passwordOk || !allowed || !mfaOk) {
        if (user) {
          const updated = await User.findOneAndUpdate(
            { _id: user._id },
            { $inc: { failedAdminLogins: 1 } },
            { new: true },
          ).select("+failedAdminLogins");
          if (updated && updated.failedAdminLogins >= 5)
            await User.updateOne(
              { _id: user._id },
              { adminLockedUntil: new Date(Date.now() + 15 * 60000) },
            );
        }
        await AuditLog.create({
          admin: user?._id,
          action: "admin.login",
          targetType: "AdminSession",
          outcome: "denied",
          requestId: req.requestId,
        });
        throw fail(
          401,
          environmentMode
            ? "Invalid email or password, or account temporarily locked."
            : "Invalid credentials or authenticator code, or account temporarily locked.",
        );
      }
      if (!(await AdminRole.exists({ slug: user.adminRole })))
        throw fail(403, "Administrative role is unavailable.");
      const token = crypto.randomBytes(48).toString("base64url");
      const csrf = crypto.randomBytes(32).toString("hex");
      await AdminSession.create({
        user: user._id,
        authMode: config.ADMIN_AUTH_MODE,
        ...(environmentMode
          ? { credentialVersion: environmentCredentialVersion(emailCredential?.passwordHash) }
          : {}),
        tokenHash: digest(token),
        csrf,
        expiresAt: new Date(Date.now() + 8 * 3600000),
        lastSeenAt: new Date(),
      });
      await User.updateOne(
        { _id: user._id },
        { failedAdminLogins: 0, $unset: { adminLockedUntil: 1 } },
      );
      await AuditLog.create({
        admin: user._id,
        action: "admin.login",
        targetType: "AdminSession",
        outcome: "success",
        requestId: req.requestId,
      });
      res.cookie(adminCookie, token, cookieOptions()).json({ data: { csrf } });
    },
  );
  router.post(
    "/auth/recover",
    requireOrigin,
    rateLimit({ windowMs: 15 * 60000, limit: 5 }),
    async (req: AdminRequest, res) => {
      if (config.ADMIN_AUTH_MODE === "env")
        throw fail(
          409,
          "Environment login is enabled. Update ADMIN_PASSWORD in the backend environment file and restart the API.",
        );
      const body = z
        .object({
          email: z.email().transform((v) => v.toLowerCase()),
          recoveryCode: z.string().regex(/^[a-f0-9]{24}$/),
          password: strongPassword,
        })
        .parse(req.body);
      const session = await mongoose.startSession();
      try {
        const passwordHash = await bcrypt.hash(body.password, 12);
        await session.withTransaction(async () => {
          const user = await User.findOneAndUpdate(
            {
              email: body.email,
              status: "active",
              adminRole: { $ne: null },
              recoveryHashes: digest(body.recoveryCode),
            },
            {
              $set: { passwordHash, failedAdminLogins: 0 },
              $unset: { adminLockedUntil: 1 },
              $pull: { recoveryHashes: digest(body.recoveryCode) },
              $inc: { sessionVersion: 1 },
            },
            { session, new: true },
          );
          if (!user)
            throw fail(
              401,
              "The recovery details are invalid or have already been used.",
            );
          await AdminSession.updateMany(
            { user: user._id },
            { revokedAt: new Date() },
            { session },
          );
          await RefreshSession.deleteMany({ user: user._id }, { session });
          await AuditLog.create(
            [
              {
                admin: user._id,
                action: "admin.password_recovered",
                targetType: "User",
                targetId: String(user._id),
                requestId: req.requestId,
                reason: "One-time offline recovery code consumed",
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      res
        .clearCookie(adminCookie, { ...cookieOptions(), maxAge: undefined })
        .status(204)
        .end();
    },
  );
  router.use(adminAuth);
  router.get("/restaurant-partners", permit("admins.manage"), async (_req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Restaurant partners are not enabled.");
    const rows = await RestaurantPartner.find().select("name email city status profileStatus invitationSentAt createdAt").sort({ createdAt: -1 }).limit(100).lean();
    res.json({ data: rows });
  });
  router.post("/restaurant-partners", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Restaurant partners are not enabled.");
    const body = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()), contactPerson: z.string().trim().max(120).default(""), contactNumber: z.string().trim().max(40).default(""), city: z.string().trim().max(120).default(""), reference: z.string().trim().max(120).default(""), notes: z.string().trim().max(2000).default(""), reason: reasonInput }).strict().parse(req.body);
    if (await User.exists({ email: body.email, adminRole: { $ne: null } })) throw fail(409, "That email belongs to an administrator and cannot be assigned to a restaurant.");
    if (await RestaurantPartner.exists({ email: body.email })) throw fail(409, "That email is already assigned to a restaurant.");
    const invitation = preparePartnerInvitation(), partnerId = new mongoose.Types.ObjectId();
    await atomic(req, "restaurant.created", "RestaurantPartner", String(partnerId), body.reason, async (session) => {
      await RestaurantPartner.create([{ _id: partnerId, name: body.name, email: body.email, contactPerson: body.contactPerson, contactNumber: body.contactNumber, city: body.city, reference: body.reference, notes: body.notes, invitationHash: invitation.hash, invitationExpiresAt: invitation.expiresAt }], { session });
    });
    const delivered = await sendPartnerInvitation(body.email, body.name, invitation.url);
    if (delivered) await RestaurantPartner.updateOne({ _id: partnerId, invitationHash: invitation.hash, status: "INVITED" }, { $set: { invitationSentAt: new Date() } });
    res.status(201).json({ data: { id: String(partnerId), status: "INVITED", invitationDelivered: delivered } });
  });
  router.post("/restaurant-partners/:partnerId/invite", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Restaurant partners are not enabled.");
    const partnerId = id(req.params.partnerId), body = z.object({ reason: reasonInput }).strict().parse(req.body), invitation = preparePartnerInvitation();
    const partner = await atomic(req, "restaurant.invitation_renewed", "RestaurantPartner", partnerId, body.reason, async (session) => {
      const row = await RestaurantPartner.findOneAndUpdate({ _id: partnerId, status: "INVITED" }, { $set: { invitationHash: invitation.hash, invitationExpiresAt: invitation.expiresAt }, $unset: { invitationSentAt: 1 } }, { new: true, session });
      if (!row) throw fail(404, "Invitation unavailable.");
      return row;
    });
    const delivered = await sendPartnerInvitation(partner.email, partner.name, invitation.url);
    if (delivered) await RestaurantPartner.updateOne({ _id: partnerId, invitationHash: invitation.hash, status: "INVITED" }, { $set: { invitationSentAt: new Date() } });
    res.json({ data: { invitationDelivered: delivered } });
  });
  router.get("/restaurant-partners/:partnerId/profile", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const partnerId = id(req.params.partnerId), partner = await RestaurantPartner.findById(partnerId).select("name email description cuisine city website contactNumber status profileStatus").lean();
    if (!partner) throw fail(404, "Restaurant unavailable.");
    const branches = await ExperienceBranch.find({ restaurantId: partnerId }).select("name address city latitude longitude verified active").lean();
    res.json({ data: { partner, branches } });
  });
  router.post("/restaurant-partners/:partnerId/verify-profile", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const partnerId = id(req.params.partnerId), body = z.object({ reason: reasonInput }).strict().parse(req.body);
    await atomic(req, "restaurant.profile_verified", "RestaurantPartner", partnerId, body.reason, async (session) => {
      const partner = await RestaurantPartner.findOneAndUpdate({ _id: partnerId, status: "ACTIVE", profileStatus: "SUBMITTED" }, { $set: { profileStatus: "VERIFIED" } }, { new: true, session });
      if (!partner || !(await ExperienceBranch.exists({ restaurantId: partnerId, active: true }).session(session))) throw fail(409, "Submitted profile or branch unavailable.");
      await ExperienceBranch.updateMany({ restaurantId: partnerId, active: true }, { $set: { verified: true } }, { session });
      return partner;
    });
    res.status(204).end();
  });
  router.get("/sponsored-experiences/review-queue", permit("admins.manage"), async (_req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const events = await ExperienceEvent.find({ reviewStatus: "SUBMITTED", active: false, restaurantId: { $exists: true } }).select("title description shortDescription experienceType cuisine tags highlights offerNotes restaurantId branchId startsAt endsAt capacity locationLabel discountLabel offerTerms mediaIds submissionVersion reviewStatus").sort({ updatedAt: 1 }).limit(100).lean();
    const partners = await RestaurantPartner.find({ _id: { $in: events.map((event) => event.restaurantId) } }).select("name profileStatus status").lean();
    const byId = new Map(partners.map((partner) => [String(partner._id), partner]));
    res.json({ data: events.map((event) => ({ ...event, restaurant: byId.get(String(event.restaurantId)) ?? null })) });
  });
  router.get("/sponsored-experiences/:eventId/submissions", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const eventId = id(req.params.eventId);
    const rows = await ExperienceEventSubmission.find({ event: eventId }).select("version snapshot submittedBy createdAt").sort({ version: -1 }).lean();
    res.json({ data: rows });
  });
  router.get("/sponsored-experiences/:eventId/media/:mediaId", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const event = await ExperienceEvent.findOne({ _id: id(req.params.eventId), reviewStatus: "SUBMITTED", active: false, mediaIds: id(req.params.mediaId) }).select("branchId").lean();
    const media = event && await ExperienceMedia.findOne({ _id: id(req.params.mediaId), branchId: event.branchId }).select("+bytes +cloudinaryPublicId").lean();
    const bytes = media && (media.cloudinaryPublicId ? await readCloudinaryPhoto(media.cloudinaryPublicId) : media.bytes);
    if (!bytes) throw fail(404, "Image unavailable.");
    res.set("Cache-Control", "private, no-store").type("image/jpeg").send(bytes);
  });
  router.post("/sponsored-experiences/:eventId/approve-publish", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED || !config.EXPERIENCES_REDEMPTION_ENABLED || !config.RESTAURANT_PUBLICATION_ENABLED) throw fail(404, "Restaurant event publication is not enabled.");
    const eventId = id(req.params.eventId);
    const body = z.object({ reason: reasonInput, submissionVersion: z.number().int().min(1), communityId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(req.body);
    await atomic(req, "experience.approved_published", "ExperienceEvent", eventId, body.reason, async (session) => {
      const event = await ExperienceEvent.findOne({ _id: eventId, reviewStatus: "SUBMITTED", active: false, submissionVersion: body.submissionVersion, startsAt: { $gt: new Date() }, restaurantId: { $exists: true } }).session(session);
      if (!event) throw fail(409, "Submission is no longer available. Refresh the review queue.");
      const partner = await RestaurantPartner.exists({ _id: event.restaurantId, status: "ACTIVE", profileStatus: "VERIFIED" }).session(session);
      const branch = await ExperienceBranch.exists({ _id: event.branchId, restaurantId: event.restaurantId, active: true, verified: true }).session(session);
      const group = await Community.exists({ _id: body.communityId, status: "active", visibility: "public" }).session(session);
      const submission = await ExperienceEventSubmission.exists({ event: event._id, restaurant: event.restaurantId, version: body.submissionVersion }).session(session);
      if (!partner || !branch || !group || !submission) throw fail(409, "Verified restaurant, active branch, submitted version or public group is unavailable.");
      experienceTerms.parse(event.offerTerms);
      await ExperienceOffer.create([{ event: event._id, branchId: event.branchId, title: event.title, terms: event.offerTerms, active: true }], { session });
      event.reviewStatus = "PUBLISHED"; event.active = true; event.sponsored = true;
      event.approvedSubmissionVersion = body.submissionVersion; event.socialPublicationId = new mongoose.Types.ObjectId(); event.communityIds = [new mongoose.Types.ObjectId(body.communityId)]; event.reviewNote = "";
      await event.save({ session }); return event;
    });
    res.status(204).end();
  });
  router.post("/sponsored-experiences/:eventId/request-changes", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const eventId = id(req.params.eventId), body = z.object({ reason: reasonInput }).strict().parse(req.body);
    await atomic(req, "experience.changes_requested", "ExperienceEvent", eventId, body.reason, async (session) => {
      const event = await ExperienceEvent.findOneAndUpdate({ _id: eventId, reviewStatus: "SUBMITTED", active: false, restaurantId: { $exists: true } }, { $set: { reviewStatus: "CHANGES_REQUIRED", reviewNote: body.reason } }, { new: true, session });
      if (!event) throw fail(409, "Submitted event unavailable."); return event;
    });
    res.status(204).end();
  });
  router.post("/sponsored-experiences/:eventId/reject", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.RESTAURANT_PARTNERS_ENABLED) throw fail(404, "Not available.");
    const eventId = id(req.params.eventId), body = z.object({ reason: reasonInput }).strict().parse(req.body);
    await atomic(req, "experience.rejected", "ExperienceEvent", eventId, body.reason, async (session) => {
      const event = await ExperienceEvent.findOneAndUpdate({ _id: eventId, reviewStatus: "SUBMITTED", active: false, restaurantId: { $exists: true } }, { $set: { reviewStatus: "REJECTED", reviewNote: body.reason } }, { new: true, session });
      if (!event) throw fail(409, "Submitted event unavailable."); return event;
    });
    res.status(204).end();
  });
  router.get("/experiences/groups", permit("admins.manage"), async (_req: AdminRequest, res) => {
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) throw fail(404, "Experiences is not enabled.");
    const groups = await Community.find({ status: "active", visibility: "public" }).select("name category").sort({ name: 1 }).lean();
    res.json({ data: groups });
  });
  router.get("/experiences/branches", permit("admins.manage"), async (_req: AdminRequest, res) => {
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) throw fail(404, "Experiences is not enabled.");
    const branches = await ExperienceBranch.find().select("name latitude longitude active").sort({ createdAt: -1 }).limit(100).lean();
    const offers = await ExperienceOffer.find({ branchId: { $in: branches.map((branch) => branch._id) } }).select("branchId title terms active").sort({ createdAt: -1 }).lean();
    const media = await ExperienceMedia.find({ branchId: { $in: branches.map((branch) => branch._id) } }).select("branchId kind").lean();
    const events = await ExperienceEvent.find({ branchId: { $in: branches.map((branch) => branch._id) } }).select("branchId title description startsAt endsAt capacity attendees active locationLabel sponsored discountLabel groupMin groupMax communityIds").sort({ startsAt: 1 }).limit(500).lean();
    const assignments = await ExperienceBranchStaff.find({ branchId: { $in: branches.map((branch) => branch._id) }, active: true }).select("branchId user").lean();
    const users = await User.find({ _id: { $in: assignments.map((assignment) => assignment.user) } }).select("name email").lean();
    const people = new Map(users.map((user) => [String(user._id), { name: user.name, email: user.email }]));
    res.json({ data: branches.map((branch) => ({ ...branch, offers: offers.filter((offer) => String(offer.branchId) === String(branch._id)), media: media.filter((item) => String(item.branchId) === String(branch._id)), events: events.filter((event) => String(event.branchId) === String(branch._id)).map((event) => ({ ...event, attendeeCount: event.attendees.length, attendees: undefined })), staff: assignments.filter((assignment) => String(assignment.branchId) === String(branch._id)).map((assignment) => people.get(String(assignment.user))).filter(Boolean) })) });
  });
  router.post("/experiences/branches/:branchId/media", permit("admins.manage"), multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 2 } }).single("file"), async (req: AdminRequest, res) => {
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) throw fail(404, "Not available.");
    const branchId = id(req.params.branchId), body = z.object({ kind: z.enum(["photo", "menu", "logo"]), reason: reasonInput }).strict().parse(req.body);
    if (!req.file || !["image/jpeg", "image/png", "image/webp"].includes(req.file.mimetype)) throw fail(400, "Choose a JPEG, PNG or WebP image.");
    if (!(await ExperienceBranch.exists({ _id: branchId, active: true }))) throw fail(404, "Restaurant unavailable.");
    if (await ExperienceMedia.countDocuments({ branchId, kind: body.kind }) >= 5) throw fail(400, "A maximum of five images per type is allowed.");
    let bytes: Buffer; try { bytes = await compressPhoto(req.file.buffer); } catch { throw fail(400, "This image could not be processed."); }
    const stored = await storePhoto(bytes, `experiences/${branchId}`), mediaId = new mongoose.Types.ObjectId();
    try {
      await atomic(req, "experience.media_created", "ExperienceMedia", String(mediaId), body.reason, async (session) => ExperienceMedia.create([{ _id: mediaId, branchId, kind: body.kind, ...stored }], { session }));
    } catch (error) { if (stored.cloudinaryPublicId) await deleteCloudinaryPhoto(stored.cloudinaryPublicId).catch(() => {}); throw error; }
    res.status(201).json({ data: { id: String(mediaId), kind: body.kind } });
  });
  router.get("/experiences/banner", permit("admins.manage"), async (_req: AdminRequest, res) => {
    const banner = await ExperienceBanner.findOne({ key: "social" }).select("headline updatedAt").lean();
    res.json({ data: banner ? { headline: banner.headline, updatedAt: banner.updatedAt } : null });
  });
  router.get("/experiences/banner/image", permit("admins.manage"), async (_req: AdminRequest, res) => {
    const banner = await ExperienceBanner.findOne({ key: "social" }).select("+bytes +cloudinaryPublicId").lean();
    const bytes = banner?.cloudinaryPublicId ? await readCloudinaryPhoto(banner.cloudinaryPublicId) : banner?.bytes;
    if (!bytes) throw fail(404, "No banner set.");
    res.type("image/jpeg").send(bytes);
  });
  router.post("/experiences/banner", permit("admins.manage"), multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 3 } }).single("file"), async (req: AdminRequest, res) => {
    const body = z.object({ headline: z.string().trim().max(80).default(""), reason: reasonInput }).strict().parse(req.body);
    const existing = await ExperienceBanner.findOne({ key: "social" }).select("+cloudinaryPublicId").lean();
    if (!req.file && !existing) throw fail(400, "Choose a JPEG, PNG or WebP image.");
    if (req.file && !["image/jpeg", "image/png", "image/webp"].includes(req.file.mimetype)) throw fail(400, "Choose a JPEG, PNG or WebP image.");
    let stored: { bytes?: Buffer; cloudinaryPublicId?: string } | undefined;
    if (req.file) {
      let bytes: Buffer; try { bytes = await compressBanner(req.file.buffer); } catch { throw fail(400, "This image could not be processed."); }
      stored = await storePhoto(bytes, "experiences/banner");
    }
    try {
      await atomic(req, "experience.banner_updated", "ExperienceBanner", "social", body.reason, async (session) => ExperienceBanner.updateOne(
        { key: "social" },
        { $set: { headline: body.headline, ...(stored ? { bytes: stored.bytes ?? undefined, cloudinaryPublicId: stored.cloudinaryPublicId ?? undefined } : {}) } },
        { upsert: true, session },
      ));
    } catch (error) { if (stored?.cloudinaryPublicId) await deleteCloudinaryPhoto(stored.cloudinaryPublicId).catch(() => {}); throw error; }
    if (stored && existing?.cloudinaryPublicId) await deleteCloudinaryPhoto(existing.cloudinaryPublicId).catch(() => {});
    res.json({ data: { updated: true } });
  });
  router.post("/experiences/banner/remove", permit("admins.manage"), async (req: AdminRequest, res) => {
    const body = z.object({ reason: reasonInput }).strict().parse(req.body);
    const existing = await ExperienceBanner.findOne({ key: "social" }).select("+cloudinaryPublicId").lean();
    await atomic(req, "experience.banner_removed", "ExperienceBanner", "social", body.reason, async (session) => ExperienceBanner.deleteOne({ key: "social" }, { session }));
    if (existing?.cloudinaryPublicId) await deleteCloudinaryPhoto(existing.cloudinaryPublicId).catch(() => {});
    res.json({ data: { removed: true } });
  });
  router.post("/experiences/branches", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) throw fail(404, "Not available.");
    const body = z.object({ name: z.string().trim().min(2).max(120), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), reason: reasonInput }).strict().parse(req.body);
    const branchId = new mongoose.Types.ObjectId();
    const data = await atomic(req, "experience.branch_created", "ExperienceBranch", String(branchId), body.reason, async (session) => {
      const [branch] = await ExperienceBranch.create([{ _id: branchId, name: body.name, latitude: body.latitude, longitude: body.longitude }], { session });
      return branch;
    });
    res.status(201).json({ data });
  });
  router.post("/experiences/branches/:branchId/staff", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) throw fail(404, "Not available.");
    const branchId = id(req.params.branchId), body = z.union([
      z.object({ userId: z.string().regex(/^[a-f\d]{24}$/i), reason: reasonInput }).strict(),
      z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), reason: reasonInput }).strict(),
    ]).parse(req.body);
    await atomic(req, "experience.staff_assigned", "ExperienceBranch", branchId, body.reason, async (session) => {
      const user = await User.findOne({ ...( "userId" in body ? { _id: body.userId } : { email: body.email }), status: "active", adminRole: null }).select("_id").session(session);
      if (!(await ExperienceBranch.exists({ _id: branchId, active: true }).session(session)) || !user) throw fail(404, "Branch or user unavailable. The staff member must already have an active Along account.");
      return ExperienceBranchStaff.findOneAndUpdate({ branchId, user: user._id }, { $set: { active: true } }, { upsert: true, new: true, session });
    });
    res.status(204).end();
  });
  router.post("/experiences/branches/:branchId/offers", permit("admins.manage"), async (req: AdminRequest, res) => {
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) throw fail(404, "Not available.");
    const branchId = id(req.params.branchId), body = z.object({ title: z.string().trim().min(2).max(120), terms: experienceTerms, reason: reasonInput }).strict().parse(req.body);
    const offerId = new mongoose.Types.ObjectId();
    const offer = await atomic(req, "experience.offer_created", "ExperienceOffer", String(offerId), body.reason, async (session) => {
      if (!(await ExperienceBranch.exists({ _id: branchId, active: true }).session(session))) throw fail(404, "Branch unavailable.");
      const [created] = await ExperienceOffer.create([{ _id: offerId, branchId, title: body.title, terms: body.terms }], { session });
      return created;
    });
    res.status(201).json({ data: offer });
  });
  router.use("/social", socialAdminRouter());
  router.use("/games", playAdminRouter());
  router.use("/airports", airportAdminRouter());
  router.use("/communities", communityAdminRouter());
  router.use("/marketing", marketingAdminRouter());
  router.get("/auth/me", (req: AdminRequest, res) =>
    res.json({
      data: {
        ...req.admin!,
        csrf: req.session!.csrf,
      } satisfies AdminSessionDto,
    }),
  );
  router.post("/auth/logout", async (req: AdminRequest, res) => {
    await AdminSession.updateOne(
      { _id: req.session!.id },
      { revokedAt: new Date() },
    );
    await audit(req, "admin.logout", "AdminSession", req.session!.id);
    res
      .clearCookie(adminCookie, { ...cookieOptions(), maxAge: undefined })
      .status(204)
      .end();
  });
  router.post("/auth/revoke-sessions", async (req: AdminRequest, res) => {
    await AdminSession.updateMany(
      { user: req.admin!.id, revokedAt: null },
      { revokedAt: new Date() },
    );
    await audit(req, "admin.sessions_revoked", "User", req.admin!.id);
    res
      .clearCookie(adminCookie, { ...cookieOptions(), maxAge: undefined })
      .status(204)
      .end();
  });
  router.get(
    "/onboarding/analytics",
    permit("dashboard.read"),
    async (_req, res) => res.json({ data: await onboardingAnalytics() }),
  );
  router.get("/dashboard", permit("dashboard.read"), async (req, res) => {
    const query = z
      .object({
        days: z.coerce.number().int().min(1).max(366).default(30),
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
        city: z.string().max(100).optional(),
        category: z.string().max(50).optional(),
      })
      .parse(req.query);
    const now = new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(Date.now() - query.days * 86400000);
    const to = query.to ? new Date(`${query.to}T23:59:59.999Z`) : now;
    if (to < from || to.getTime() - from.getTime() > 366 * 86400000)
      throw fail(400, "Choose a date range of up to 366 days.");
    const window = { $gte: from, $lte: to };
    const scopedUsers = query.city
      ? await Profile.find({ city: query.city }).distinct("user")
      : undefined;
    const users: Record<string, unknown> = {
      adminRole: null,
      ...(scopedUsers ? { _id: { $in: scopedUsers } } : {}),
    };
    const activities: Record<string, unknown> = {
      ...(scopedUsers ? { creator: { $in: scopedUsers } } : {}),
      ...(query.category ? { category: query.category } : {}),
    };
    const today = new Date(now);
    today.setUTCHours(0, 0, 0, 0);
    const [
      totalUsers,
      newUsers,
      todayUsers,
      dailyActive,
      monthlyActive,
      verified,
      suspended,
      activePlans,
      matches,
      conversations,
      pendingReports,
      pendingVerifications,
      growth,
      distribution,
      geography,
      severity,
      recent,
    ] = await Promise.all([
      User.countDocuments(users),
      User.countDocuments({ ...users, createdAt: window }),
      User.countDocuments({ ...users, createdAt: { $gte: today } }),
      User.countDocuments({
        ...users,
        lastActiveAt: { $gte: new Date(Date.now() - 86400000) },
      }),
      User.countDocuments({
        ...users,
        lastActiveAt: { $gte: new Date(Date.now() - 30 * 86400000) },
      }),
      User.countDocuments({ ...users, identityVerified: true }),
      User.countDocuments({
        ...users,
        status: { $in: ["suspended", "banned"] },
      }),
      Activity.countDocuments({ ...activities, status: "active" }),
      Match.countDocuments({ active: true }),
      Conversation.countDocuments(),
      Report.countDocuments({
        status: { $in: ["pending", "new", "under_review", "escalated"] },
      }),
      Verification.countDocuments({ status: { $in: ["pending", "appealed"] } }),
      User.aggregate([
        { $match: { ...users, createdAt: window } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Activity.aggregate([
        { $match: { ...activities, createdAt: window } },
        { $group: { _id: "$category", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Profile.aggregate([
        { $match: { city: query.city ?? { $type: "string" } } },
        { $group: { _id: "$city", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
      Report.aggregate([
        { $match: { createdAt: window } },
        {
          $group: {
            _id: { $ifNull: ["$severity", "unclassified"] },
            count: { $sum: 1 },
          },
        },
      ]),
      AuditLog.find()
        .sort({ _id: -1 })
        .limit(7)
        .select("action targetType createdAt outcome")
        .lean(),
    ]);
    res.json({
      data: {
        scope: {
          from,
          to,
          city: query.city ?? "All cities",
          category: query.category ?? "All categories",
        },
        metrics: {
          totalUsers,
          newUsers,
          todayUsers,
          dailyActive,
          monthlyActive,
          verified,
          suspended,
          activePlans,
          matches,
          conversations,
          pendingReports,
          pendingVerifications,
          confirmedMeetings: null,
          premiumSubscribers: null,
          monthlyRevenue: null,
          cancellations: null,
        },
        growth: growth.map((v) => ({ date: v._id, users: v.count })),
        categories: distribution.map((v) => ({ name: v._id, count: v.count })),
        geography,
        severity,
        recent,
        notes: {
          activity:
            "Active user counts reflect recorded authenticated requests. Matching, report and verification totals are platform-wide.",
          billing: "Billing and confirmed meeting tracking are not enabled.",
        },
      },
    });
  });
  router.get("/users", permit("users.read"), async (req, res) => {
    const query = pagination
      .extend({
        status: z.enum(["active", "suspended", "banned", "deleted"]).optional(),
        verified: z.enum(["true", "false"]).optional(),
        city: z.string().max(100).optional(),
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
      })
      .parse(req.query);
    const filter: Record<string, unknown> = { adminRole: null };
    if (query.q)
      filter.$or = [
        { name: { $regex: escaped(query.q), $options: "i" } },
        { email: { $regex: escaped(query.q), $options: "i" } },
        ...(mongoose.isObjectIdOrHexString(query.q)
          ? [{ _id: new mongoose.Types.ObjectId(query.q) }]
          : []),
      ];
    if (query.status) filter.status = query.status;
    if (query.verified) filter.identityVerified = query.verified === "true";
    if (query.city)
      filter._id = {
        $in: await Profile.find({ city: query.city }).distinct("user"),
      };
    if (query.from || query.to)
      filter.createdAt = {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lte: new Date(`${query.to}T23:59:59Z`) } : {}),
      };
    const [data, total] = await Promise.all([
      User.find(filter)
        .select(userFields)
        .sort({ _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean(),
      User.countDocuments(filter),
    ]);
    const profiles = await Profile.find({
      user: { $in: data.map((v) => v._id) },
    })
      .select("user city area onboardingComplete")
      .lean();
    const byId = new Map(profiles.map((p) => [String(p.user), p]));
    res.json({
      data: {
        items: data.map((v) => ({
          ...v,
          profile: byId.get(String(v._id)) ?? null,
        })),
        total,
        page: query.page,
        limit: query.limit,
      },
    });
  });
  router.get(
    "/users/:id",
    permit("users.read"),
    async (req: AdminRequest, res) => {
      const userId = id(req.params.id);
      const user = await User.findOne({ _id: userId, adminRole: null })
        .select(userFields)
        .lean();
      if (!user) throw fail(404, "User not found.");
      const [profile, activities, matches, history] = await Promise.all([
        Profile.findOne({ user: userId })
          .select(
            "bio occupation city area interests photos onboardingComplete",
          )
          .lean(),
        Activity.find({ creator: userId, status: "active" })
          .select("title category zone status")
          .limit(20)
          .lean(),
        Match.countDocuments({ users: userId }),
        AuditLog.find({ targetId: userId })
          .sort({ _id: -1 })
          .limit(20)
          .select("action reason createdAt outcome")
          .lean(),
      ]);
      await audit(req, "user.viewed", "User", userId);
      const progress = await completion(userId);
      res.json({
        data: {
          user,
          profile,
          activities,
          matchCount: matches,
          history,
          onboarding: {
            state: progress.state,
            checks: progress.checks,
            eligible: progress.eligible,
            currentStep: progress.profile?.onboarding?.currentStep ?? 1,
            quickStartCompleted:
              progress.profile?.onboarding?.quickStartCompleted ?? false,
          },
        },
      });
    },
  );
  router.post("/users/:id/action", async (req: AdminRequest, res) => {
    const body = z
      .object({
        action: z.enum([
          "suspend",
          "reactivate",
          "ban",
          "restrict_posting",
          "restore_posting",
          "restrict_messaging",
          "restore_messaging",
        ]),
        reason: reasonInput,
      })
      .parse(req.body);
    const current = await User.findById(id(req.params.id)).select("status");
    const permission =
      body.action === "ban" ||
      (body.action === "reactivate" && current?.status === "banned")
        ? "users.ban"
        : "users.suspend";
    if (!req.admin!.permissions.includes(permission)) {
      await audit(
        req,
        "access.denied",
        "permission",
        permission,
        undefined,
        undefined,
        "denied",
      );
      throw fail(403, "Your role does not permit this action.");
    }
    const userId = id(req.params.id);
    const data = await atomic(
      req,
      `user.${body.action}`,
      "User",
      userId,
      body.reason,
      async (session) => {
        const status =
          body.action === "suspend"
            ? "suspended"
            : body.action === "ban"
              ? "banned"
              : body.action === "reactivate"
                ? "active"
                : undefined;
        const update = status
          ? { status }
          : {
              [`restrictions.${body.action.includes("posting") ? "posting" : "messaging"}`]:
                body.action.startsWith("restrict"),
            };
        const user = await User.findOneAndUpdate(
          {
            _id: userId,
            adminRole: null,
            status: {
              $nin:
                body.action === "reactivate" &&
                !req.admin!.permissions.includes("users.ban")
                  ? ["deleted", "banned"]
                  : ["deleted"],
            },
          },
          { $set: update, $inc: { sessionVersion: 1 } },
          { new: true, session },
        )
          .select(userFields)
          .lean();
        if (!user) throw fail(404, "User not found.");
        await RefreshSession.deleteMany({ user: userId }, { session });
        return user;
      },
    );
    res.json({ data });
  });
  router.get(
    "/users-export",
    permit("users.export"),
    async (req: AdminRequest, res) => {
      const users = await User.find({ adminRole: null })
        .select("status identityVerified createdAt")
        .sort({ _id: -1 })
        .limit(10000)
        .lean();
      await audit(
        req,
        "users.exported",
        "User",
        "aggregate-report",
        "Limited non-identifying user report",
        { count: users.length },
      );
      res.json({
        data: {
          headers: [
            "account_status",
            "identity_verified",
            "registration_month",
          ],
          rows: users.map((u) => [
            u.status,
            u.identityVerified,
            u.createdAt.toISOString().slice(0, 7),
          ]),
        },
      });
    },
  );
  router.get(
    "/verifications",
    permit("verification.review"),
    async (req, res) => {
      const { page, limit } = pagination.parse(req.query);
      const [items, total] = await Promise.all([
        Verification.find()
          .populate("user", "name email identityVerified")
          .sort({ _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Verification.countDocuments(),
      ]);
      res.json({ data: { items, total, page, limit } });
    },
  );
  router.post(
    "/verifications/:id/review",
    permit("verification.review"),
    async (req: AdminRequest, res) => {
      const body = z
        .object({
          status: z.enum(["approved", "rejected", "more_info"]),
          reason: reasonInput,
        })
        .parse(req.body);
      const target = id(req.params.id);
      const data = await atomic(
        req,
        `verification.${body.status}`,
        "Verification",
        target,
        body.reason,
        async (session) => {
          const verification = await Verification.findOneAndUpdate(
            {
              _id: target,
              status: { $in: ["pending", "appealed", "more_info"] },
            },
            {
              status: body.status,
              reason: body.reason,
              reviewedBy: req.admin!.id,
            },
            { session, new: true },
          );
          if (!verification)
            throw fail(409, "This verification is no longer awaiting review.");
          if (verification.type === "identity")
            await User.updateOne(
              { _id: verification.user },
              { identityVerified: body.status === "approved" },
              { session },
            );
          return verification;
        },
      );
      res.json({ data });
    },
  );
  router.get("/activities", permit("activities.moderate"), async (req, res) => {
    const query = pagination
      .extend({
        category: z.string().max(50).optional(),
        status: z.enum(["active", "paused", "deleted"]).optional(),
        type: z.enum(["need", "offer", "together"]).optional(),
      })
      .parse(req.query);
    const filter = {
      ...(query.q
        ? { title: { $regex: escaped(query.q), $options: "i" } }
        : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
    };
    const [items, total] = await Promise.all([
      Activity.find(filter)
        .select("-approximateLocation")
        .populate("creator", "name status")
        .sort({ _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean(),
      Activity.countDocuments(filter),
    ]);
    res.json({ data: { items, total, page: query.page, limit: query.limit } });
  });
  router.post(
    "/activities/:id/action",
    permit("activities.moderate"),
    async (req: AdminRequest, res) => {
      const body = z
        .object({
          status: z.enum(["active", "paused", "deleted"]),
          reason: reasonInput,
        })
        .parse(req.body);
      const target = id(req.params.id);
      const data = await atomic(
        req,
        `activity.${body.status}`,
        "ActivityPost",
        target,
        body.reason,
        async (session) => {
          const doc = await Activity.findByIdAndUpdate(
            target,
            { status: body.status },
            { new: true, session },
          );
          if (!doc) throw fail(404, "Activity not found.");
          return doc;
        },
      );
      res.json({ data });
    },
  );
  router.get("/categories", permit("categories.manage"), async (_req, res) => {
    const { liveActivityFilter } = await import("../activities.js");
    const { discoveryUserIds } = await import("../onboarding.js");
    const counts = await Activity.aggregate([
      {
        $match: {
          ...liveActivityFilter(),
          creator: { $in: await discoveryUserIds() },
        },
      },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);
    const bySlug = new Map(counts.map((c) => [c._id, c.count]));
    res.json({
      data: (
        await Category.find().sort({ displayOrder: 1, name: 1 }).lean()
      ).map((c) => ({
        ...c,
        liveCount: c.active ? (bySlug.get(c.slug) ?? 0) : 0,
      })),
    });
  });
  const categoryInput = z.object({
    name: z.string().trim().min(2).max(80),
    slug: z.string().regex(/^[a-z][a-z0-9-]{1,49}$/),
    description: z.string().max(500).default(""),
    coverAssetKey: z
      .enum([
        "coffee",
        "commute",
        "travel",
        "food",
        "shopping",
        "fitness",
        "movies",
        "hobbies",
        "sports",
        "learning",
        "events",
        "culture",
        "volunteering",
      ])
      .optional(),
    coverImageUrl: z
      .union([
        z.literal(""),
        z
          .url()
          .max(2000)
          .refine((v) => v.startsWith("https://"), "Use an HTTPS image URL."),
      ])
      .optional(),
    icon: z.string().max(60).default("sparkles-outline"),
    active: z.boolean(),
    displayOrder: z.number().int().min(0).max(1000).default(0),
    cities: z.array(z.string().max(100)).max(50).default([]),
    riskLevel: z.enum(["low", "medium", "high"]).default("low"),
    allowedTypes: z
      .array(z.enum(["need", "offer", "together"]))
      .min(1)
      .default(["need", "offer", "together"]),
    moderationRequired: z.boolean().default(false),
    reason: reasonInput,
  });
  router.post(
    "/categories",
    permit("categories.manage"),
    async (req: AdminRequest, res) => {
      const { reason, ...body } = categoryInput.parse(req.body);
      if (/room|accommodat/i.test(body.slug) && body.active)
        throw fail(400, "Accommodation is not enabled in the MVP.");
      const data = await atomic(
        req,
        "category.created",
        "Category",
        body.slug,
        reason,
        async (session) => (await Category.create([body], { session }))[0],
      );
      res.status(201).json({ data });
    },
  );
  router.patch(
    "/categories/:id",
    permit("categories.manage"),
    async (req: AdminRequest, res) => {
      const { reason, ...parsed } = categoryInput
        .omit({ slug: true })
        .partial()
        .extend({ reason: reasonInput })
        .parse(req.body);
      // Partial updates must never reset omitted fields to creation defaults.
      const body = Object.fromEntries(
        Object.entries(parsed).filter(([key]) =>
          Object.prototype.hasOwnProperty.call(req.body, key),
        ),
      );
      const target = id(req.params.id);
      const data = await atomic(
        req,
        "category.updated",
        "Category",
        target,
        reason,
        async (session) => {
          const original = await Category.findById(target).session(session);
          if (!original) throw fail(404, "Category not found.");
          if (/room|accommodat/i.test(original.slug) && body.active)
            throw fail(400, "Accommodation is not enabled in the MVP.");
          return Category.findByIdAndUpdate(
            target,
            { $set: body },
            { new: true, session, runValidators: true },
          );
        },
      );
      res.json({ data });
    },
  );
  router.get("/reports", permit("reports.review"), async (req, res) => {
    const { page, limit } = pagination.parse(req.query);
    const [items, total] = await Promise.all([
      Report.find()
        .select("+evidenceText")
        .populate("reporter target", "name status")
        .sort({ priority: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Report.countDocuments(),
    ]);
    res.json({ data: { items, total, page, limit } });
  });
  router.post(
    "/reports/:id/review",
    permit("reports.review"),
    async (req: AdminRequest, res) => {
      const body = z
        .object({
          status: z.enum([
            "under_review",
            "escalated",
            "action_taken",
            "resolved",
            "dismissed",
          ]),
          severity: z.enum(["low", "medium", "high", "critical"]),
          removeContent: z.boolean().default(false),
          reason: reasonInput,
        })
        .parse(req.body);
      const target = id(req.params.id);
      const data = await atomic(
        req,
        `report.${body.status}`,
        "Report",
        target,
        body.reason,
        async (session) => {
          const report = await Report.findByIdAndUpdate(
            target,
            {
              status: body.status,
              severity: body.severity,
              priority:
                body.severity === "critical"
                  ? 100
                  : body.severity === "high"
                    ? 50
                    : 0,
              $push: {
                notes: { text: body.reason, by: req.admin!.id, at: new Date() },
              },
              assignedTo: req.admin!.id,
            },
            { new: true, session },
          );
          if (!report) throw fail(404, "Report not found.");
          if (body.removeContent) {
            if (!report.message && !report.groupMessage)
              throw fail(
                400,
                "This report has no removable message. Use profile or Social moderation controls.",
              );
            if (report.message) {
              const message = await Message.findById(report.message)
                .select("+attachment.asset")
                .session(session);
              if (message?.attachment?.asset)
                await queueAsset(message.attachment.asset, session);
              await Message.deleteOne({ _id: report.message }, { session });
            }
            if (report.groupMessage) {
              const message = await PlanGroupMessage.findById(
                report.groupMessage,
              )
                .select("+attachment.asset")
                .session(session);
              if (message?.attachment?.asset)
                await queueAsset(message.attachment.asset, session);
              await PlanGroupMessage.deleteOne(
                { _id: report.groupMessage },
                { session },
              );
              if (report.group)
                await PlanGroup.updateOne(
                  { _id: report.group },
                  { $inc: { contentRevision: 1 } },
                  { session },
                );
            }
          }
          return report;
        },
      );
      res.json({ data });
    },
  );
  const matchingInput = z
    .object({
      romantic: z.number().min(0).max(100),
      activity: z.number().min(0).max(100),
      location: z.number().min(0).max(100),
      lifestyle: z.number().min(0).max(100),
      radiusKm: z.number().min(1).max(100),
      minScore: z.number().min(0).max(100),
      frequencyHours: z.number().int().min(1).max(168),
      expiresDays: z.number().int().min(1).max(90),
    })
    .refine(
      (v) => v.romantic + v.activity + v.location + v.lifestyle === 100,
      "Compatibility weights must total 100%.",
    );
  router.get("/matching", permit("matching.configure"), async (_req, res) =>
    res.json({
      data: (await PlatformSetting.findOne({ key: "matching" }).lean()) ?? {
        key: "matching",
        version: 0,
        value: {
          romantic: 35,
          activity: 30,
          location: 20,
          lifestyle: 15,
          radiusKm: 25,
          minScore: 40,
          frequencyHours: 24,
          expiresDays: 14,
        },
        history: [],
      },
    }),
  );
  router.put(
    "/matching",
    permit("matching.configure"),
    async (req: AdminRequest, res) => {
      const body = z
        .object({
          version: z.number().int().min(0),
          value: matchingInput,
          reason: reasonInput,
        })
        .parse(req.body);
      const data = await atomic(
        req,
        "matching.configured",
        "PlatformSetting",
        "matching",
        body.reason,
        async (session) => {
          let doc = await PlatformSetting.findOne({ key: "matching" }).session(
            session,
          );
          if ((doc?.version ?? 0) !== body.version)
            throw fail(409, "Configuration changed. Reload before saving.");
          if (!doc)
            doc = new PlatformSetting({
              key: "matching",
              version: 0,
              value: body.value,
              history: [],
            });
          if (doc.version > 0)
            doc.history.push({
              version: doc.version,
              value: doc.value,
              reason: body.reason,
              admin: new mongoose.Types.ObjectId(req.admin!.id),
              at: new Date(),
            });
          doc.value = body.value;
          doc.version++;
          await doc.save({ session });
          return doc;
        },
      );
      res.json({ data });
    },
  );
  router.get("/audit-logs", permit("audit.read"), async (req, res) => {
    const { page, limit, q } = pagination.parse(req.query);
    const filter = q ? { action: { $regex: escaped(q), $options: "i" } } : {};
    const [items, total] = await Promise.all([
      AuditLog.find(filter)
        .populate("admin", "name")
        .sort({ _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);
    res.json({ data: { items, total, page, limit } });
  });
  router.get("/roles", permit("admins.manage"), async (_req, res) =>
    res.json({
      data: {
        roles: await AdminRole.find().lean(),
        admins: await User.find({ adminRole: { $ne: null } })
          .select("name email adminRole status")
          .lean(),
      },
    }),
  );
  router.get("/system-health", permit("system.read"), async (_req, res) =>
    res.json({
      data: {
        database:
          mongoose.connection.readyState === 1 ? "connected" : "disconnected",
        uptimeSeconds: Math.floor(process.uptime()),
        now: new Date(),
        memoryMb: Math.round(process.memoryUsage().heapUsed / 1048576),
        socketService: runtimeStatus.sockets ? "running" : "not started",
        billing: "disabled",
        emailDelivery: emailConfigured()
          ? "configured; delivery not probed"
          : "not configured",
        httpMetrics: requestMetrics(),
        clientErrorsLastHour: await ClientDiagnostic.countDocuments({
          createdAt: { $gte: new Date(Date.now() - 3600000) },
        }),
        operationsAlerts: config.OPERATIONS_ALERT_URL
          ? "webhook configured; delivery not probed"
          : "structured logs only; configure alert routing",
      },
    }),
  );
  return router;
}
