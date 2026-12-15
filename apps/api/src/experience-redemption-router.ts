import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { authenticate, type AuthedRequest } from "./auth.js";
import { config } from "./config.js";
import { memberRateKey, rateLimitMessage } from "./rate-limits.js";
import { completeExperienceRedemption, confirmExperienceFallbackPin, issueExperienceFallbackPin, requestExperienceFallback, respondExperienceAttendance, startExperienceRedemption } from "./experience-redemption-service.js";
import { cancelExperienceBooking, confirmExperienceBooking, getExperienceCoupon, requestExperienceBooking } from "./experience-booking-service.js";
import { ExperienceAttendance, ExperienceBooking, ExperienceBookingProposal, ExperienceBranch, ExperienceBranchStaff, ExperienceCoupon, ExperienceOffer, ExperienceRedemptionRequest, ExperienceEvent, ExperienceMedia, ExperienceBanner, ExperienceDiscussionMessage } from "./experience-models.js";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { readCloudinaryPhoto } from "./photos.js";
import { communityAccess } from "./community-service.js";
import { Activity, ActivityInterest, Block, Profile, User } from "./models.js";
import { calculateRedemption } from "./experience-redemption.js";
import { experienceEventCards } from "./experience-event-cards.js";
import { requireVerifiedIdentity } from "./identity-required.js";
import { experienceHangoutsRouter } from "./experience-hangouts-router.js";
import { canManageBranch, managedBranchIds } from "./experience-staff-access.js";

const id = z.string().regex(/^[a-f\d]{24}$/i);
const amount = z.number().int().nonnegative().max(1000000000);
const coordinate = z.object({ present: z.literal(true), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracyMeters: z.number().nonnegative().max(10000), measuredAt: z.number().int().nonnegative() }).strict();

/** Internal beta API. Caller identity comes exclusively from the member session. */
export function experienceRedemptionRouter() {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!config.EXPERIENCES_REDEMPTION_ENABLED) { res.status(404).json({ error: { message: "Not available." } }); return; }
    next();
  });
  router.use(authenticate);
  router.use(rateLimit({ windowMs: 60000, limit: 20, keyGenerator: memberRateKey, message: rateLimitMessage }));
  router.use("/events/:eventId/hangouts", experienceHangoutsRouter());
  router.get("/events", async (req: AuthedRequest, res) => {
    const query = z.object({ communityId: id.optional(), cursor: z.string().max(200).optional() }).strict().parse(req.query);
    if (query.cursor && !query.communityId) throw Object.assign(new Error("Invalid cursor."), { status: 400 });
    let cursor: { startsAt: string; id: string } | undefined;
    if (query.cursor) {
      try { cursor = z.object({ startsAt: z.iso.datetime(), id }).strict().parse(JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8"))); }
      catch { throw Object.assign(new Error("Invalid cursor."), { status: 400 }); }
    }
    if (query.communityId) await communityAccess(req.userId!, query.communityId, false);
    const filter = { active: true, endsAt: { $gt: new Date() }, ...(query.communityId ? { sponsored: true, communityIds: new mongoose.Types.ObjectId(query.communityId) } : {}), ...(cursor ? { $or: [{ startsAt: { $gt: new Date(cursor.startsAt) } }, { startsAt: new Date(cursor.startsAt), _id: { $gt: new mongoose.Types.ObjectId(cursor.id) } }] } : {}) };
    const events = await ExperienceEvent.find(filter).select("+savedBy").sort({ startsAt: 1, _id: 1 }).limit(query.communityId ? 21 : 100).lean();
    const more = !!query.communityId && events.length > 20;
    if (more) events.pop();
    const last = events.at(-1);
    const next = more && last ? Buffer.from(JSON.stringify({ startsAt: last.startsAt.toISOString(), id: String(last._id) })).toString("base64url") : null;
    const items = await experienceEventCards(req.userId!, events);
    res.json({ data: query.communityId ? { items, next } : items });
  });
  router.get("/banner", async (_req: AuthedRequest, res) => {
    const banner = await ExperienceBanner.findOne({ key: "social" }).select("headline updatedAt").lean();
    res.json({ data: banner ? { headline: banner.headline, version: +banner.updatedAt } : null });
  });
  router.get("/banner/image", async (_req: AuthedRequest, res) => {
    const banner = await ExperienceBanner.findOne({ key: "social" }).select("+bytes +cloudinaryPublicId").lean();
    const bytes = banner?.cloudinaryPublicId ? await readCloudinaryPhoto(banner.cloudinaryPublicId) : banner?.bytes;
    if (!bytes) { res.status(404).end(); return; }
    res.type("image/jpeg").send(bytes);
  });
  router.get("/media/:mediaId", async (req: AuthedRequest, res) => {
    const media = await ExperienceMedia.findById(id.parse(req.params.mediaId)).select("+bytes +cloudinaryPublicId").lean();
    const branch = media && await ExperienceBranch.findOne({ _id: media.branchId, active: true }).select("restaurantId").lean();
    if (!media || !branch || (branch.restaurantId && !(await ExperienceEvent.exists({ branchId: branch._id, restaurantId: branch.restaurantId, active: true, reviewStatus: "PUBLISHED", mediaIds: media._id, endsAt: { $gt: new Date() } })))) { res.status(404).json({ error: { message: "Image unavailable." } }); return; }
    const bytes = media.cloudinaryPublicId ? await readCloudinaryPhoto(media.cloudinaryPublicId) : media.bytes;
    if (!bytes) { res.status(404).end(); return; }
    res.type("image/jpeg").send(bytes);
  });
  router.post("/events/:eventId/save", async (req: AuthedRequest, res) => {
    const body = z.object({ saved: z.boolean() }).strict().parse(req.body);
    const event = await ExperienceEvent.findOne({ _id: id.parse(req.params.eventId), active: true, endsAt: { $gt: new Date() } }).select("branchId").lean();
    if (!event || !(await ExperienceBranch.exists({ _id: event.branchId, active: true }))) { res.status(404).json({ error: { message: "Event unavailable." } }); return; }
    await ExperienceEvent.updateOne({ _id: event._id, active: true }, body.saved ? { $addToSet: { savedBy: new mongoose.Types.ObjectId(req.userId!) } } : { $pull: { savedBy: new mongoose.Types.ObjectId(req.userId!) } });
    res.json({ data: { saved: body.saved } });
  });
  router.post("/events/:eventId/join", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    const user = new mongoose.Types.ObjectId(req.userId!), now = new Date();
    const eventId = id.parse(req.params.eventId);
    const found = await ExperienceEvent.findOne({ _id: eventId, active: true, startsAt: { $gt: now } }).select("branchId attendees").lean();
    if (!found || !(await ExperienceBranch.exists({ _id: found.branchId, active: true }))) { res.status(409).json({ error: { message: "Event unavailable." } }); return; }
    if (found.attendees.some((item) => String(item) === req.userId)) { res.json({ data: { joined: true } }); return; }
    const updated = await ExperienceEvent.findOneAndUpdate({ _id: eventId, active: true, startsAt: { $gt: now }, attendees: { $ne: user }, $expr: { $lt: [{ $size: "$attendees" }, "$capacity"] } }, { $addToSet: { attendees: user } }, { new: true });
    if (!updated) { const joined = await ExperienceEvent.exists({ _id: eventId, active: true, startsAt: { $gt: now }, attendees: user }); if (!joined) { res.status(409).json({ error: { message: "This event is full or unavailable." } }); return; } }
    res.json({ data: { joined: true } });
  });
  router.post("/events/:eventId/leave", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    const eventId=id.parse(req.params.eventId);
    await mongoose.connection.transaction(async session=>{
      const event=await ExperienceEvent.findOneAndUpdate({ _id:eventId, attendees:req.userId }, { $pull: { attendees: new mongoose.Types.ObjectId(req.userId!) } }, {new:true,session});
      if (!event) return;
      if (await Activity.exists({ experienceEvent:eventId, status:"active", ownerState:"live", $or:[{creator:req.userId},{participants:req.userId}] }).session(session)) throw Object.assign(new Error("Leave or close your event hangouts before leaving this event."),{status:409});
    });
    res.json({ data: { joined: false } });
  });
  router.get("/events/:eventId/discussion", async (req: AuthedRequest, res) => {
    const eventId = id.parse(req.params.eventId);
    const input = z.object({ before: z.coerce.number().int().positive().optional() }).strict().parse(req.query);
    const event = await ExperienceEvent.findOne({ _id: eventId, active: true, reviewStatus: "PUBLISHED", attendees: req.userId, endsAt: { $gt: new Date() } }).select("title startsAt endsAt groupMin groupMax").lean();
    if (!event) { res.status(404).json({ error: { message: "Join this event to view the discussion." } }); return; }
    const blocks = await Block.find({ $or: [{ user: req.userId }, { target: req.userId }] }).select("user target").lean();
    const hidden = blocks.map((b) => String(b.user) === req.userId ? b.target : b.user);
    const rows = await ExperienceDiscussionMessage.find({ event: eventId, sender: { $nin: hidden }, ...(input.before ? { sequence: { $lt: input.before } } : {}) }).sort({ sequence: -1 }).limit(51).lean();
    const more = rows.length > 50, messages = rows.slice(0,50).reverse();
    const users = await User.find({ _id: { $in: messages.map((m) => m.sender) }, status: "active" }).select("name").lean();
    const names = new Map(users.map((user) => [String(user._id), user.name]));
    res.json({ data: { title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, groupMin: event.groupMin, groupMax: event.groupMax, messages: messages.filter((m) => names.has(String(m.sender))).map((m) => ({ id: String(m._id), sequence: m.sequence, text: m.text, own: String(m.sender) === req.userId, name: names.get(String(m.sender)), createdAt: m.createdAt })), nextBefore: more ? messages[0]?.sequence : null } });
  });
  router.post("/events/:eventId/discussion", async (req: AuthedRequest, res) => {
    const eventId = id.parse(req.params.eventId), body = z.object({ text: z.string().trim().min(1).max(2000), clientId: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/) }).strict().parse(req.body);
    await requireVerifiedIdentity(req.userId!);
    const sender = await User.findById(req.userId).select("restrictions").lean();
    if (sender?.restrictions?.messaging) throw Object.assign(new Error("Messaging is restricted. Contact support to appeal."), { status: 403 });
    let messageId = "";
    await mongoose.connection.transaction(async (session) => {
      const event = await ExperienceEvent.findOneAndUpdate({ _id: eventId, active: true, reviewStatus: "PUBLISHED", attendees: req.userId, endsAt: { $gt: new Date() } }, { $inc: { discussionSequence: 1 } }, { new: true, session }).select("+discussionSequence");
      if (!event) throw Object.assign(new Error("Join this event to participate."), { status: 404 });
      const existing = await ExperienceDiscussionMessage.findOne({ event: eventId, sender: req.userId, clientId: body.clientId }).session(session);
      if (existing) { if (existing.text !== body.text) throw Object.assign(new Error("This retry has different text."), { status: 409 }); messageId = String(existing._id); return; }
      const [message] = await ExperienceDiscussionMessage.create([{ event: eventId, sender: req.userId, sequence: event.discussionSequence, text: body.text, clientId: body.clientId }], { session });
      messageId = String(message!._id);
    });
    res.status(201).json({ data: { id: messageId } });
  });
  router.get("/events/:eventId/offer", async (req: AuthedRequest, res) => {
    const eventId=id.parse(req.params.eventId);
    if (!(await ExperienceEvent.exists({ _id:eventId, active:true, reviewStatus:"PUBLISHED", attendees:req.userId, endsAt:{$gt:new Date()} }))) { res.status(404).json({error:{message:"Event unavailable."}}); return; }
    const offer=await ExperienceOffer.findOne({ event:eventId, active:true }).select("title terms").lean();
    if (!offer) { res.status(404).json({error:{message:"Offer unavailable."}}); return; }
    res.json({data:{id:String(offer._id),title:offer.title}});
  });
  router.get("/offers", async (_req: AuthedRequest, res) => {
    const offers = await ExperienceOffer.find({ active: true, event: { $exists: false } }).select("title branchId terms").limit(100).lean();
    const branches = await ExperienceBranch.find({ _id: { $in: offers.map((offer) => offer.branchId) }, active: true }).select("name").lean();
    const names = new Map(branches.map((branch) => [String(branch._id), branch.name]));
    res.json({ data: offers.filter((offer) => names.has(String(offer.branchId))).map((offer) => ({ id: String(offer._id), title: offer.title, branch: names.get(String(offer.branchId)), discountBasisPoints: offer.terms?.discountBasisPoints, minimumAttendance: offer.terms?.minimumAttendance })) });
  });
  router.get("/bookings/mine", async (req: AuthedRequest, res) => {
    const bookings = await ExperienceBooking.find({ confirmedMembers: req.userId, status: "confirmed" }).select("activity branchId startsAt endsAt status").sort({ startsAt: 1 }).limit(100).lean();
    res.json({ data: bookings });
  });
  router.get("/bookings/proposals/mine", async (req: AuthedRequest, res) => {
    const proposals = await ExperienceBookingProposal.find({ organizer: req.userId, status: "pending" }).select("activity offer startsAt endsAt status").sort({ startsAt: 1 }).limit(100).lean();
    res.json({ data: proposals });
  });
  router.get("/staff/bookings", async (req: AuthedRequest, res) => {
    const branches = await managedBranchIds(req.userId!);
    const proposals = await ExperienceBookingProposal.find({ branchId: { $in: branches }, status: "pending" }).select("activity offer startsAt endsAt status branchId").sort({ startsAt: 1 }).limit(100).lean();
    const offers = await ExperienceOffer.find({ _id: { $in: proposals.map((proposal) => proposal.offer) } }).select("title").lean();
    const titles = new Map(offers.map((offer) => [String(offer._id), offer.title]));
    res.json({ data: proposals.map((proposal) => ({ ...proposal, offerTitle: titles.get(String(proposal.offer)) ?? "Experience" })) });
  });
  router.get("/staff/access", async (req: AuthedRequest, res) => {
    res.json({ data: { staff: (await managedBranchIds(req.userId!)).length > 0 } });
  });
  router.get("/staff/requests", async (req: AuthedRequest, res) => {
    const branches = await managedBranchIds(req.userId!);
    const rows = await ExperienceRedemptionRequest.find({ branchId: { $in: branches }, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: new Date() } }).select("expiresAt status booking").sort({ expiresAt: 1 }).limit(50).lean();
    res.json({ data: rows.map((row) => ({ id: String(row._id), status: row.status, expiresAt: row.expiresAt })) });
  });
  router.get("/attendance/pending", async (req: AuthedRequest, res) => {
    const now = new Date();
    const rows = await ExperienceRedemptionRequest.find({ eligibleMembers: req.userId, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: now } }).select("booking branchId requiredAttendance expiresAt status").sort({ expiresAt: 1 }).limit(50).lean();
    const bookings = await ExperienceBooking.find({ _id: { $in: rows.map((row) => row.booking) }, status: "confirmed", confirmedMembers: req.userId }).select("_id activity").lean();
    const activities = await Activity.find({ _id: { $in: bookings.map((booking) => booking.activity) }, status: "active" }).select("creator").lean();
    const interests = await ActivityInterest.find({ activity: { $in: bookings.map((booking) => booking.activity) }, user: req.userId, status: "accepted" }).select("activity").lean();
    const activePlans = new Set(activities.map((activity) => String(activity._id)));
    const eligiblePlans = new Set([...activities.filter((activity) => String(activity.creator) === req.userId).map((activity) => String(activity._id)), ...interests.map((interest) => String(interest.activity)).filter((activity) => activePlans.has(activity))]);
    const allowed = new Set(bookings.filter((booking) => eligiblePlans.has(String(booking.activity))).map((booking) => String(booking._id)));
    const branches = await ExperienceBranch.find({ _id: { $in: rows.map((row) => row.branchId) }, active: true }).select("name").lean();
    const names = new Map(branches.map((branch) => [String(branch._id), branch.name]));
    res.json({ data: rows.filter((row) => allowed.has(String(row.booking)) && names.has(String(row.branchId))).map((row) => ({ id: String(row._id), bookingId: String(row.booking), branch: names.get(String(row.branchId)), expiresAt: row.expiresAt, requiredAttendance: row.requiredAttendance, status: row.status })) });
  });
  router.get("/staff/requests/:requestId", async (req: AuthedRequest, res) => {
    const row = await ExperienceRedemptionRequest.findById(id.parse(req.params.requestId)).select("branchId booking requiredAttendance expiresAt status billSnapshot").lean();
    if (!row || !(await canManageBranch(req.userId!, row.branchId))) { res.status(404).json({ error: { message: "Request unavailable." } }); return; }
    const responses = await ExperienceAttendance.find({ request: row._id }).select("member status").lean();
    const users = await User.find({ _id: { $in: responses.map((response) => response.member) }, status: "active" }).select("name").lean();
    const names = new Map(users.map((user) => [String(user._id), user.name]));
    res.json({ data: { id: String(row._id), bookingId: String(row.booking), requiredAttendance: row.requiredAttendance, expiresAt: row.expiresAt, status: row.status, bill: row.billSnapshot, calculation: calculateRedemption(row.billSnapshot as Parameters<typeof calculateRedemption>[0]), responses: responses.map((response) => ({ memberId: String(response.member), name: names.get(String(response.member)) ?? "Member", status: response.status })) } });
  });
  router.post("/staff/coupon-lookup", async (req: AuthedRequest, res) => {
    const body = z.object({ code: z.string().regex(/^[a-zA-Z0-9_-]{24}$/) }).strict().parse(req.body);
    const hash = crypto.createHash("sha256").update(body.code).digest("hex");
    const coupon = await ExperienceCoupon.findOne({ codeHash: hash }).select("booking status validFrom validUntil").lean();
    const booking = coupon && await ExperienceBooking.findOne({ _id: coupon.booking, status: "confirmed" }).select("branchId startsAt endsAt").lean();
    if (!coupon || !booking || !(await canManageBranch(req.userId!, booking.branchId))) { res.status(404).json({ error: { message: "Coupon unavailable." } }); return; }
    res.json({ data: { couponId: String(coupon._id), status: coupon.status, validFrom: coupon.validFrom, validUntil: coupon.validUntil, startsAt: booking.startsAt, endsAt: booking.endsAt } });
  });
  router.post("/bookings/request", async (req: AuthedRequest, res) => {
    const body = z.object({ activityId: id, offerId: id, startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }).strict().parse(req.body);
    const proposal = await requestExperienceBooking(body.activityId, body.offerId, req.userId!, new Date(body.startsAt), new Date(body.endsAt));
    res.status(201).json({ data: { proposalId: String(proposal._id), status: proposal.status } });
  });
  router.post("/bookings/:proposalId/confirm", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    res.json({ data: await confirmExperienceBooking(id.parse(req.params.proposalId), req.userId!) });
  });
  router.post("/bookings/:proposalId/cancel", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    await cancelExperienceBooking(id.parse(req.params.proposalId), req.userId!);
    res.status(204).end();
  });
  router.get("/bookings/:bookingId/coupon", async (req: AuthedRequest, res) => {
    res.json({ data: await getExperienceCoupon(id.parse(req.params.bookingId), req.userId!) });
  });
  router.post("/coupons/:couponId/start", async (req: AuthedRequest, res) => {
    const body = z.object({ totalMinor: amount, eligibleMinor: amount }).strict().parse(req.body);
    const result = await startExperienceRedemption(id.parse(req.params.couponId), req.userId!, body);
    res.status(201).json({ data: { requestId: String(result._id), expiresAt: result.expiresAt } });
  });
  router.post("/:requestId/attendance", async (req: AuthedRequest, res) => {
    const body = z.discriminatedUnion("present", [z.object({ present: z.literal(false) }).strict(), coordinate]).parse(req.body);
    res.json({ data: await respondExperienceAttendance(id.parse(req.params.requestId), req.userId!, body) });
  });
  router.post("/:requestId/fallback", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    res.json({ data: await requestExperienceFallback(id.parse(req.params.requestId), req.userId!) });
  });
  router.post("/:requestId/fallback/:memberId/pin", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    res.json({ data: await issueExperienceFallbackPin(id.parse(req.params.requestId), id.parse(req.params.memberId), req.userId!) });
  });
  router.post("/:requestId/fallback/confirm", async (req: AuthedRequest, res) => {
    const body = z.object({ pin: z.string().regex(/^\d{6}$/) }).strict().parse(req.body);
    res.json({ data: await confirmExperienceFallbackPin(id.parse(req.params.requestId), req.userId!, body.pin) });
  });
  router.post("/:requestId/complete", async (req: AuthedRequest, res) => {
    z.object({}).strict().parse(req.body);
    const result = await completeExperienceRedemption(id.parse(req.params.requestId), req.userId!);
    res.json({ data: { redemptionId: String(result!._id), calculation: result!.calculation } });
  });
  return router;
}
