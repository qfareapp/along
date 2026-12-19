import { Router } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import multer from "multer";
import { compressPhoto } from "../compress-photo.js";
import { storePhoto, readCloudinaryPhoto, deleteCloudinaryPhoto } from "../photos.js";
import { z } from "zod";
import { MarketingApplication, MarketingCreator, MarketingCampaign, MarketingCollaboration, MarketingContent, MarketingPerformanceSnapshot, MarketingEvidence, MarketingSettings, MarketingLink, MarketingClick, collaborationStatuses } from "./marketing-models.js";
import { AuditLog } from "./models.js";
import { fail, permit, type AdminRequest } from "./security.js";

const text = (max = 200) => z.string().trim().max(max).default("");
const creatorInput = z.object({
  name: z.string().trim().min(1).max(100), instagram: z.string().trim().transform(v => v.replace(/^@/, "").toLowerCase()).pipe(z.string().regex(/^[a-z0-9._]{1,30}$/)),
  email: z.union([z.email().max(254), z.literal("")]).default(""), phone: text(40), city: text(100),
  category: z.enum(["Lifestyle", "Food", "Travel", "Fashion", "Entertainment", "Comedy", "Photography", "Dating and relationships", "College and student lifestyle", "Bengali content", "Other"]),
  language: text(100), medianViews: z.number().int().min(0).max(1000000000).optional(), averageViews: z.number().int().min(0).max(1000000000).optional(),
  audienceLocation: text(100), kolkataAudiencePercent: z.number().min(0).max(100).optional(),
  status: z.enum(["active", "inactive", "archived"]).default("active"), notes: text(3000), onboardedAt: z.coerce.date().optional(),
}).strict();
const campaignInput = z.object({
  name: z.string().trim().min(1).max(150), description: text(3000),
  type: z.enum(["Influencer collaboration", "App promotion", "Brand awareness", "Restaurant promotion", "College ambassador", "Social media advertising", "Offline QR campaign", "Other"]),
  objective: z.enum(["Increase app awareness", "Increase website traffic", "Increase app store visits", "Promote Along features", "Promote sponsored experiences", "General brand promotion"]),
  city: text(100), audience: text(500), startsAt: z.coerce.date(), endsAt: z.coerce.date(),
  budgetPaise: z.number().int().min(0).max(100000000000), status: z.enum(["draft", "active", "paused", "completed", "cancelled"]).default("draft"),
  instructions: text(3000), deliverables: text(3000), notes: text(3000),
}).strict().refine(v => v.endsAt > v.startsAt, { message: "End date must be after start date", path: ["endsAt"] });
const objectId = z.string().refine(mongoose.isObjectIdOrHexString, "Invalid ID");
const reason = z.string().trim().min(10).max(1500);
const transitions: Record<string, string[]> = {
  enquiry_received: ["under_negotiation", "rejected", "cancelled"], under_negotiation: ["confirmed", "rejected", "cancelled"],
  // Subsequent states depend on financial and tracking workflows, which must be implemented before activation.
  confirmed: ["cancelled"],
};
async function audited<T>(req: AdminRequest, action: string, work: (session: mongoose.ClientSession) => Promise<{ value: T; target: string; before?: unknown; after?: unknown; reason?: string }>) {
  const session = await mongoose.startSession();
  try { return await session.withTransaction(async () => {
    const result = await work(session);
    await AuditLog.create([{ admin: req.admin!.id, action, targetType: "marketing", targetId: result.target, reason: result.reason, metadata: { before: result.before, after: result.after }, requestId: req.requestId }], { session });
    return result.value;
  }); } finally { await session.endSession(); }
}
export function marketingAdminRouter() {
  const router = Router();
  router.use(permit("admins.manage"));
  router.get("/applications", async (_req, res) => {
    const items = await MarketingApplication.find().sort({ createdAt: -1 }).limit(200).lean();
    res.json({ data: items });
  });
  router.post("/applications/:id/decision", async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id);
    const body = z.object({ decision: z.enum(["accepted", "rejected"]), reason }).strict().parse(req.body);
    const result = await audited(req, `marketing.application.${body.decision}`, async session => {
      const application = await MarketingApplication.findById(id).session(session);
      if (!application) throw fail(404, "Application not found.");
      if (application.status !== "pending") throw fail(409, "Application was already reviewed. Refresh the page.");
      let creator = null;
      if (body.decision === "accepted") {
        creator = await MarketingCreator.findOne({ instagram: application.instagram }).session(session);
        if (!creator) {
          [creator] = await MarketingCreator.create([{ name: application.name, instagram: application.instagram, email: application.email, city: application.city, category: application.category, status: "active" }], { session });
        }
      }
      const updated = await MarketingApplication.findOneAndUpdate({ _id: id, status: "pending" }, { $set: { status: body.decision, reviewedBy: req.admin!.id, reviewedAt: new Date(), reviewReason: body.reason, ...(creator ? { creator: creator._id } : {}) } }, { new: true, session }).lean();
      if (!updated) throw fail(409, "Application was already reviewed. Refresh the page.");
      return { value: updated, target: id, before: { status: "pending" }, after: { status: body.decision, creator: creator?._id }, reason: body.reason };
    });
    res.json({ data: result });
  });
  router.get("/creators", async (req, res) => {
    const q = z.string().trim().max(100).default("").parse(req.query.q);
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    const filter = q ? { $or: [{ name: { $regex: escaped, $options: "i" } }, { instagram: { $regex: escaped, $options: "i" } }] } : {};
    const [items, total] = await Promise.all([MarketingCreator.find(filter).sort({ createdAt: -1 }).skip((page-1)*25).limit(25).lean(), MarketingCreator.countDocuments(filter)]);
    res.json({ data: { items, total, page } });
  });
  router.post("/creators", async (req: AdminRequest, res) => {
    const body = creatorInput.parse(req.body);
    const value = await audited(req, "marketing.creator.create", async session => { const [doc] = await MarketingCreator.create([body], { session }); return { value: doc, target: String(doc._id), after: doc.toObject() }; });
    res.status(201).json({ data: value });
  });
  router.patch("/creators/:id", async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id); const { reason: why, ...values } = creatorInput.partial().extend({ reason }).strict().parse(req.body);
    const value = await audited(req, "marketing.creator.update", async session => { const before = await MarketingCreator.findById(id).session(session).lean(); if (!before) throw fail(404, "Influencer not found."); const after = await MarketingCreator.findByIdAndUpdate(id, { $set: values }, { new: true, runValidators: true, session }).lean(); return { value: after, target: id, before, after, reason: why }; });
    res.json({ data: value });
  });
  router.get("/campaigns", async (_req, res) => res.json({ data: await MarketingCampaign.find().sort({ createdAt: -1 }).limit(100).lean() }));
  router.post("/campaigns", async (req: AdminRequest, res) => {
    const body = campaignInput.parse(req.body);
    const value = await audited(req, "marketing.campaign.create", async session => { const [doc] = await MarketingCampaign.create([body], { session }); return { value: doc, target: String(doc._id), after: doc.toObject() }; });
    res.status(201).json({ data: value });
  });
  router.patch("/campaigns/:id/status", async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id); const body = z.object({ status: z.enum(["draft", "active", "paused", "completed", "cancelled"]), reason }).strict().parse(req.body);
    const allowed: Record<string, string[]> = { draft: ["active", "cancelled"], active: ["paused", "completed", "cancelled"], paused: ["active", "completed", "cancelled"] };
    const result = await audited(req, "marketing.campaign.status", async session => {
      const before = await MarketingCampaign.findById(id).session(session).lean(); if (!before) throw fail(404, "Campaign not found.");
      if (!(allowed[before.status] ?? []).includes(body.status)) throw fail(409, "Campaign status transition is not allowed.");
      if (body.status === "active" && before.endsAt <= new Date()) throw fail(409, "Campaign has already ended.");
      const after = await MarketingCampaign.findOneAndUpdate({ _id: id, status: before.status }, { $set: { status: body.status } }, { new: true, session }).lean();
      if (!after) throw fail(409, "Campaign changed. Reload and try again.");
      return { value: after, target: id, before, after, reason: body.reason };
    }); res.json({ data: result });
  });
  router.get("/collaborations", async (_req, res) => res.json({ data: await MarketingCollaboration.find().populate("creator", "name instagram").populate("campaign", "name").sort({ createdAt: -1 }).limit(100).lean() }));
  router.post("/collaborations", async (req: AdminRequest, res) => {
    const body = z.object({ creator: objectId, campaign: objectId }).strict().parse(req.body);
    const value = await audited(req, "marketing.collaboration.create", async session => {
      if (!await MarketingCreator.exists({ _id: body.creator, status: "active" }).session(session) || !await MarketingCampaign.exists({ _id: body.campaign, status: { $in: ["draft", "active"] } }).session(session)) throw fail(400, "Select an active influencer and an available campaign.");
      const [doc] = await MarketingCollaboration.create([{ ...body, statusHistory: [{ status: "enquiry_received", admin: req.admin!.id, at: new Date() }] }], { session }); return { value: doc, target: String(doc._id), after: doc.toObject() };
    }); res.status(201).json({ data: value });
  });
  router.patch("/collaborations/:id/status", async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id); const body = z.object({ status: z.enum(collaborationStatuses), reason }).strict().parse(req.body);
    const value = await audited(req, "marketing.collaboration.status", async session => {
      const before = await MarketingCollaboration.findById(id).session(session).lean(); if (!before) throw fail(404, "Collaboration not found.");
      if (!(transitions[before.status] ?? []).includes(body.status)) throw fail(409, "This status transition is not available.");
      // Confirmation is withheld until frozen commercial terms and approval controls exist.
      if (body.status === "confirmed") throw fail(409, "Confirmation requires commercial terms, which are not yet available.");
      const after = await MarketingCollaboration.findOneAndUpdate({ _id: id, status: before.status }, { $set: { status: body.status }, $push: { statusHistory: { status: body.status, admin: req.admin!.id, at: new Date(), reason: body.reason } } }, { new: true, session }).lean();
      if (!after) throw fail(409, "Collaboration changed. Reload and try again."); return { value: after, target: id, before, after, reason: body.reason };
    }); res.json({ data: value });
  });
  router.post("/collaborations/:id/confirm", async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id);
    const money = z.number().int().min(0).max(10000000000);
    const terms = z.object({ model: z.enum(["fixed", "views", "clicks", "hybrid"]), fixedPaise: money, viewsRatePerThousandPaise: money, minimumViews: z.number().int().min(0).max(1000000000), viewsCapPaise: money, clickRatePaise: money, minimumVisitors: z.number().int().min(0).max(1000000000), clickCapPaise: money, totalCapPaise: money, bonusPaise: money, deductionPaise: money, measurementDays: z.number().int().min(1).max(365), agreementNotes: z.string().trim().max(3000).default("") }).strict();
    const body = z.object({ terms, reason }).strict().parse(req.body);
    const result = await audited(req, "marketing.collaboration.confirm", async session => {
      const before = await MarketingCollaboration.findById(id).session(session).lean();
      if (!before) throw fail(404, "Collaboration not found.");
      if (before.status !== "under_negotiation" || before.termsConfirmedAt) throw fail(409, "Only an unconfirmed collaboration under negotiation can be confirmed.");
      const creator = await MarketingCreator.findOne({ _id: before.creator, status: "active" }).select("name").session(session).lean();
      const campaign = await MarketingCampaign.exists({ _id: before.campaign, status: { $in: ["draft", "active"] } }).session(session);
      if (!creator || !campaign) throw fail(409, "Influencer or campaign is unavailable.");
      const after = await MarketingCollaboration.findOneAndUpdate({ _id: id, status: "under_negotiation", termsConfirmedAt: { $exists: false } }, { $set: { status: "confirmed", terms: body.terms, termsConfirmedAt: new Date() }, $push: { statusHistory: { status: "confirmed", admin: req.admin!.id, at: new Date(), reason: body.reason } } }, { new: true, session }).lean();
      if (!after) throw fail(409, "Collaboration changed. Reload and try again.");
      const label = creator.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "creator";
      const token = `${label}-${crypto.randomBytes(12).toString("hex")}`;
      const [link] = await MarketingLink.create([{ token, collaboration: after._id, creator: after.creator, campaign: after.campaign, placement: "universal", createdBy: req.admin!.id }], { session });
      await AuditLog.create([{ admin: req.admin!.id, action: "marketing.link.create", targetType: "marketing", targetId: String(link._id), reason: body.reason, metadata: { after: link.toObject() }, requestId: req.requestId }], { session });
      return { value: after, target: id, before, after, reason: body.reason };
    });
    res.json({ data: result });
  });
  router.get("/content", async (req, res) => {
    const collaboration = objectId.parse(req.query.collaboration);
    const [content, snapshots] = await Promise.all([
      MarketingContent.find({ collaboration }).sort({ createdAt: -1 }).limit(100).lean(),
      MarketingPerformanceSnapshot.find({ collaboration }).sort({ measuredAt: -1 }).limit(500).lean(),
    ]);
    res.json({ data: { content, snapshots } });
  });
  router.post("/content", async (req: AdminRequest, res) => {
    const body = z.object({ collaboration: objectId, type: z.enum(["reel", "story", "post", "other"]), url: z.url().max(500).refine((v) => { const u = new URL(v); return u.protocol === "https:" && (u.hostname === "instagram.com" || u.hostname === "www.instagram.com") && !u.username && !u.password; }, "Use an Instagram HTTPS link."), description: text(3000), submittedAt: z.coerce.date().optional(), approvalStatus: z.enum(["pending", "approved", "rejected"]).default("pending"), publishedAt: z.coerce.date().optional(), measurementStartsAt: z.coerce.date().optional(), measurementEndsAt: z.coerce.date().optional(), notes: text(3000), reason }).strict().refine(v => !v.measurementStartsAt || !v.measurementEndsAt || v.measurementEndsAt > v.measurementStartsAt, "Measurement end must be after its start.").parse(req.body);
    const { reason: why, ...data } = body;
    const value = await audited(req, "marketing.content.create", async session => {
      if (!await MarketingCollaboration.exists({ _id: data.collaboration }).session(session)) throw fail(404, "Collaboration not found.");
      const [doc] = await MarketingContent.create([data], { session });
      return { value: doc, target: String(doc._id), after: doc.toObject(), reason: why };
    });
    res.status(201).json({ data: value });
  });
  router.post("/performance", async (req: AdminRequest, res) => {
    const count = z.number().int().min(0).max(1000000000);
    const body = z.object({ content: objectId, label: z.enum(["day_7", "day_15", "day_30", "custom"]), measuredAt: z.coerce.date(), verifiedViews: count, organicViews: count.optional(), boostedViews: count.optional(), reached: count.optional(), likes: count.optional(), comments: count.optional(), shares: count.optional(), saves: count.optional(), notes: text(3000), reason }).strict().parse(req.body);
    if (body.organicViews !== undefined && body.organicViews > body.verifiedViews) throw fail(400, "Organic views cannot exceed verified views.");
    if (body.boostedViews !== undefined && body.boostedViews > body.verifiedViews) throw fail(400, "Boosted views cannot exceed verified views.");
    const { reason: why, ...data } = body;
    const value = await audited(req, "marketing.performance.create", async session => {
      const content = await MarketingContent.findById(data.content).session(session).lean();
      if (!content) throw fail(404, "Content not found.");
      const [doc] = await MarketingPerformanceSnapshot.create([{ ...data, collaboration: content.collaboration, recordedBy: req.admin!.id }], { session });
      return { value: doc, target: String(doc._id), after: doc.toObject(), reason: why };
    });
    res.status(201).json({ data: value });
  });
  router.post("/content/:id/evidence", multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1 } }).single("file"), async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id);
    const why = reason.parse(req.body.reason);
    if (!req.file) throw fail(400, "An image is required.");
    if (!await MarketingContent.exists({ _id: id })) throw fail(404, "Content not found.");
    let image: Buffer;
    try { image = await compressPhoto(req.file.buffer, 200000); } catch { throw fail(400, "Upload a valid image."); }
    const stored = await storePhoto(image, `marketing-${id}`);
    try {
      const value = await audited(req, "marketing.evidence.upload", async session => {
        if (!await MarketingContent.exists({ _id: id }).session(session)) throw fail(404, "Content not found.");
        const [doc] = await MarketingEvidence.create([{ content: id, ...stored, uploadedBy: req.admin!.id }], { session });
        return { value: { id: String(doc._id) }, target: String(doc._id), after: { content: id }, reason: why };
      });
      res.status(201).json({ data: value });
    } catch (error) {
      if (stored.cloudinaryPublicId) await deleteCloudinaryPhoto(stored.cloudinaryPublicId).catch(() => {});
      throw error;
    }
  });
  router.get("/content/:id/evidence", async (req, res) => {
    const id = objectId.parse(req.params.id);
    res.json({ data: await MarketingEvidence.find({ content: id }).select("_id createdAt uploadedBy").sort({ createdAt: -1 }).limit(100).lean() });
  });
  router.get("/content/:id/evidence/:evidenceId", async (req, res) => {
    const id = objectId.parse(req.params.id), evidenceId = objectId.parse(req.params.evidenceId);
    const item = await MarketingEvidence.findOne({ _id: evidenceId, content: id }).select("+bytes +cloudinaryPublicId").lean();
    const bytes = item && (item.cloudinaryPublicId ? await readCloudinaryPhoto(item.cloudinaryPublicId) : item.bytes);
    if (!bytes) throw fail(404, "Evidence unavailable.");
    res.set("Cache-Control", "private, no-store").type("image/jpeg").send(bytes);
  });
  const defaultSettings = { fixedPaise: 30000, viewsRatePerThousandPaise: 5000, clickRatePaise: 50, viewsCapPaise: 250000, clickCapPaise: 100000, totalCapPaise: 380000, measurementDays: 30, linkValidityDays: 90, deduplicationHours: 24, trafficRetentionDays: 90, defaultBudgetPaise: 0 };
  router.get("/settings", async (_req, res) => {
    const settings = await MarketingSettings.findOne({ key: "default" }).lean();
    res.json({ data: settings ?? defaultSettings });
  });
  router.patch("/settings", async (req: AdminRequest, res) => {
    const money = z.number().int().min(0).max(10000000000);
    const body = z.object({ fixedPaise: money, viewsRatePerThousandPaise: money, clickRatePaise: money, viewsCapPaise: money, clickCapPaise: money, totalCapPaise: money, measurementDays: z.number().int().min(1).max(365), linkValidityDays: z.number().int().min(1).max(3650), deduplicationHours: z.number().int().min(1).max(720), trafficRetentionDays: z.number().int().min(1).max(365), defaultBudgetPaise: money, reason }).strict().parse(req.body);
    const { reason: why, ...settings } = body;
    const value = await audited(req, "marketing.settings.update", async session => {
      const before = await MarketingSettings.findOne({ key: "default" }).session(session).lean();
      const after = await MarketingSettings.findOneAndUpdate({ key: "default" }, { $set: settings }, { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true, session }).lean();
      return { value: after, target: "default", before: before ?? defaultSettings, after, reason: why };
    }); res.json({ data: value });
  });
  router.get("/links", async (req, res) => {
    const collaboration = objectId.parse(req.query.collaboration);
    const links = await MarketingLink.find({ collaboration }).sort({ createdAt: -1 }).limit(100).lean();
    const counts = await MarketingClick.aggregate([{ $match: { link: { $in: links.map(l => l._id) } } }, { $group: { _id: "$link", rawClicks: { $sum: 1 }, botClicks: { $sum: { $cond: ["$bot", 1, 0] } }, android: { $sum: { $cond: [{ $eq: ["$device", "android"] }, 1, 0] } }, ios: { $sum: { $cond: [{ $eq: ["$device", "ios"] }, 1, 0] } }, desktop: { $sum: { $cond: [{ $eq: ["$device", "desktop"] }, 1, 0] } } } }]);
    const byLink = new Map(counts.map(c => [String(c._id), c]));
    res.json({ data: links.map(link => ({ ...link, path: `/r/${link.token}`, counts: byLink.get(String(link._id)) ?? { rawClicks: 0, botClicks: 0, android: 0, ios: 0, desktop: 0 } })) });
  });
  router.post("/links", async (req: AdminRequest, res) => {
    const body = z.object({ collaboration: objectId, placement: z.enum(["universal", "instagram_bio", "instagram_story", "instagram_dm", "whatsapp", "qr_code", "other"]), expiresAt: z.coerce.date().optional(), reason }).strict().parse(req.body);
    if (body.expiresAt && body.expiresAt <= new Date()) throw fail(400, "Expiry must be in the future.");
    const result = await audited(req, "marketing.link.create", async session => {
      const collab = await MarketingCollaboration.findById(body.collaboration).session(session).lean();
      if (!collab) throw fail(404, "Collaboration not found.");
      if (!["confirmed", "tracking_link_generated", "content_awaited", "content_submitted", "content_approved", "campaign_live", "under_evaluation"].includes(collab.status)) throw fail(409, "Confirm the collaboration and its commercial terms before generating links.");
      const creator = await MarketingCreator.findOne({ _id: collab.creator, status: "active" }).session(session).lean();
      if (!creator) throw fail(409, "Influencer must be active.");
      const label = creator.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "creator";
      const token = `${label}-${crypto.randomBytes(12).toString("hex")}`;
      const [link] = await MarketingLink.create([{ token, collaboration: collab._id, creator: collab.creator, campaign: collab.campaign, placement: body.placement, ...(body.expiresAt ? { expiresAt: body.expiresAt } : {}), createdBy: req.admin!.id }], { session });
      return { value: { ...link.toObject(), path: `/r/${token}` }, target: String(link._id), after: link.toObject(), reason: body.reason };
    }); res.status(201).json({ data: result });
  });
  router.patch("/links/:id", async (req: AdminRequest, res) => {
    const id = objectId.parse(req.params.id), body = z.object({ active: z.boolean(), reason }).strict().parse(req.body);
    const result = await audited(req, "marketing.link.status", async session => {
      const before = await MarketingLink.findById(id).session(session).lean(); if (!before) throw fail(404, "Link not found.");
      const after = await MarketingLink.findByIdAndUpdate(id, { $set: { active: body.active } }, { new: true, session }).lean();
      return { value: after, target: id, before, after, reason: body.reason };
    }); res.json({ data: result });
  });
  return router;
}
