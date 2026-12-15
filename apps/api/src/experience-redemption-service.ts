import mongoose from "mongoose";
import { ExperienceAttendance, ExperienceBooking, ExperienceBranch, ExperienceBranchStaff, ExperienceCoupon, ExperienceRedemption, ExperienceRedemptionRequest } from "./experience-models.js";
import { calculateRedemption, isLocationEligible, requiredAttendance, verifiedAttendance, type AttendanceStatus } from "./experience-redemption.js";
import { z } from "zod";
import crypto from "node:crypto";
import { config } from "./config.js";
import { ExperienceAttendancePin } from "./experience-models.js";
import { requireCurrentExperienceMembers } from "./experience-eligibility.js";
import { canManageBranch } from "./experience-staff-access.js";
import { enqueuePush } from "./push.js";

const unavailable = () => Object.assign(new Error("Redemption unavailable or requirements not met."), { status: 409 });
export const termsSchema = z.object({
  minimumAttendance: z.number().int().min(1), requireAll: z.boolean(),
  discountBasisPoints: z.number().int().min(0).max(10000), commissionBasisPoints: z.number().int().min(0).max(10000),
  minimumMinor: z.number().int().nonnegative().optional(), capMinor: z.number().int().nonnegative().optional(),
  radiusMeters: z.number().positive().max(1000), maxAccuracyMeters: z.number().positive().max(500),
  maxAgeMs: z.number().int().positive().max(300000), approvalMs: z.number().int().min(30000).max(900000),
  allowFallback: z.boolean().default(false),
}).strict();

function pinDigest(requestId: string, memberId: string, pin: string): string {
  if (!config.JWT_SECRET) throw Object.assign(new Error("PIN verification is unavailable."), { status: 503 });
  return crypto.createHmac("sha256", config.JWT_SECRET).update(`experience-pin:${requestId}:${memberId}:${pin}`).digest("hex");
}

export async function requestExperienceFallback(requestId: string, memberId: string, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const request = await ExperienceRedemptionRequest.findOneAndUpdate({ _id: requestId, eligibleMembers: memberId, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: now } }, { $set: { status: "AWAITING_APPROVAL" } }, { new: true, session });
    if (!request) throw unavailable();
    const booking = await ExperienceBooking.findOne({ _id: request.booking, status: "confirmed", confirmedMembers: memberId }).session(session);
    const coupon = await ExperienceCoupon.exists({ _id: request.coupon, status: "REDEMPTION_PENDING", activeRequest: request._id, validUntil: { $gt: now } }).session(session);
    if (!booking || !coupon || !termsSchema.parse(booking.terms).allowFallback) throw unavailable();
    await requireCurrentExperienceMembers(booking.activity, request.eligibleMembers.map(String), session, booking.membershipRevision);
    const row = await ExperienceAttendance.findOneAndUpdate({ request: request._id, member: memberId }, { $set: { status: "FALLBACK_REQUIRED" }, $unset: { method: "" } }, { new: true, session });
    if (!row) throw unavailable();
    await ExperienceAttendancePin.updateOne({ request: request._id, member: memberId }, { $set: { usedAt: now } }, { session });
    return { status: row.status };
  });
}

/** Return the PIN only to the authorized staff caller; store a keyed hash. */
export async function issueExperienceFallbackPin(requestId: string, memberId: string, staffId: string, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const request = await ExperienceRedemptionRequest.findOneAndUpdate({ _id: requestId, eligibleMembers: memberId, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: now } }, { $inc: { __v: 1 } }, { new: true, session });
    if (!request || !(await canManageBranch(staffId, request.branchId, session))) throw unavailable();
    const booking = await ExperienceBooking.findOne({ _id: request.booking, status: "confirmed", confirmedMembers: memberId }).session(session);
    const coupon = await ExperienceCoupon.exists({ _id: request.coupon, activeRequest: request._id, status: "REDEMPTION_PENDING", validUntil: { $gt: now } }).session(session);
    const response = await ExperienceAttendance.exists({ request: request._id, member: memberId, status: "FALLBACK_REQUIRED" }).session(session);
    if (!booking || !coupon || !response || !termsSchema.parse(booking.terms).allowFallback) throw unavailable();
    await requireCurrentExperienceMembers(booking.activity, request.eligibleMembers.map(String), session, booking.membershipRevision);
    const previous = await ExperienceAttendancePin.findOne({ request: request._id, member: memberId }).session(session);
    if ((previous?.generations ?? 0) >= 3) throw unavailable();
    const pin = crypto.randomInt(0, 1000000).toString().padStart(6, "0");
    const expiresAt = new Date(Math.min(+now + 60000, +request.expiresAt));
    await ExperienceAttendancePin.findOneAndUpdate({ request: request._id, member: memberId }, { $set: { branchId: request.branchId, digest: pinDigest(requestId, memberId, pin), expiresAt, attempts: 0, usedAt: null }, $inc: { generations: 1 } }, { upsert: true, session, setDefaultsOnInsert: false });
    return { pin, expiresAt };
  });
}

export async function confirmExperienceFallbackPin(requestId: string, memberId: string, pin: string, now = new Date()) {
  if (!/^\d{6}$/.test(pin)) throw unavailable();
  return mongoose.connection.transaction(async (session) => {
    const request = await ExperienceRedemptionRequest.findOneAndUpdate({ _id: requestId, eligibleMembers: memberId, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: now } }, { $inc: { __v: 1 } }, { new: true, session });
    if (!request) throw unavailable();
    const booking = await ExperienceBooking.findOne({ _id: request.booking, status: "confirmed", confirmedMembers: memberId }).session(session);
    const coupon = await ExperienceCoupon.exists({ _id: request.coupon, activeRequest: request._id, status: "REDEMPTION_PENDING", validUntil: { $gt: now } }).session(session);
    const stored = await ExperienceAttendancePin.findOne({ request: request._id, member: memberId, branchId: request.branchId, expiresAt: { $gt: now }, usedAt: null, attempts: { $lt: 3 } }).select("+digest").session(session);
    if (!booking || !coupon || !stored || !termsSchema.parse(booking.terms).allowFallback) throw unavailable();
    await requireCurrentExperienceMembers(booking.activity, request.eligibleMembers.map(String), session, booking.membershipRevision);
    const actual = Buffer.from(pinDigest(requestId, memberId, pin), "hex"), expected = Buffer.from(stored.digest, "hex");
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      stored.attempts++; await stored.save({ session });
      return { verified: false };
    }
    const row = await ExperienceAttendance.findOneAndUpdate({ request: request._id, member: memberId, status: "FALLBACK_REQUIRED" }, { $set: { status: "FALLBACK_VERIFIED", method: "pin" } }, { new: true, session });
    if (!row) throw unavailable();
    stored.usedAt = now; await stored.save({ session });
    const rows = await ExperienceAttendance.find({ request: request._id }).session(session).lean();
    request.status = verifiedAttendance(request.eligibleMembers.map(String), rows.map((item) => ({ memberId: String(item.member), status: item.status as AttendanceStatus }))) >= request.requiredAttendance ? "APPROVAL_THRESHOLD_MET" : "AWAITING_APPROVAL";
    await request.save({ session });
    return { verified: true };
  });
}

/** Staff identity must come from an authenticated caller, never from request input. */
export async function startExperienceRedemption(couponId: string, staffId: string, bill: { totalMinor: number; eligibleMinor: number }, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const existing = await ExperienceCoupon.findById(couponId).session(session);
    if (existing?.status === "REDEMPTION_PENDING" && existing.activeRequest) {
      const prior = await ExperienceRedemptionRequest.findOne({ _id: existing.activeRequest, expiresAt: { $lte: now }, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] } }).session(session);
      if (prior && await canManageBranch(staffId, prior.branchId, session)) {
        prior.status = "EXPIRED"; await prior.save({ session });
        existing.status = "GENERATED"; existing.activeRequest = null; await existing.save({ session });
      }
    }
    const coupon = await ExperienceCoupon.findOneAndUpdate(
      { _id: couponId, status: "GENERATED", validFrom: { $lte: now }, validUntil: { $gt: now } },
      { $set: { status: "REDEMPTION_PENDING" } }, { new: true, session },
    );
    if (!coupon) throw unavailable();
    const booking = await ExperienceBooking.findOne({ _id: coupon.booking, status: "confirmed", startsAt: { $lte: now }, endsAt: { $gt: now } }).session(session);
    if (!booking || !(await canManageBranch(staffId, booking.branchId, session)) || !(await ExperienceBranch.exists({ _id: booking.branchId, active: true }).session(session))) throw unavailable();
    const terms = termsSchema.parse(booking.terms);
    const members = booking.confirmedMembers.map(String);
    const required = requiredAttendance(members, terms.minimumAttendance, terms.requireAll);
    await requireCurrentExperienceMembers(booking.activity, members, session, booking.membershipRevision);
    const snapshot = { totalMinor: bill.totalMinor, eligibleMinor: bill.eligibleMinor, discountBasisPoints: terms.discountBasisPoints, commissionBasisPoints: terms.commissionBasisPoints, minimumMinor: terms.minimumMinor, capMinor: terms.capMinor };
    calculateRedemption(snapshot);
    const [request] = await ExperienceRedemptionRequest.create([{ coupon: coupon._id, booking: booking._id, branchId: booking.branchId, staffId, eligibleMembers: booking.confirmedMembers, requiredAttendance: required, billSnapshot: snapshot, expiresAt: new Date(Math.min(+now + terms.approvalMs, +coupon.validUntil)), status: "AWAITING_APPROVAL" }], { session });
    await ExperienceAttendance.insertMany(members.map((member) => ({ request: request!._id, member, status: "PENDING" })), { session });
    for (const member of members) await enqueuePush({key:`experience-attendance:${request!._id}`,user:member,actor:staffId,kind:"experience",target:String(booking._id)},session);
    coupon.activeRequest = request!._id;
    await coupon.save({ session });
    return request!;
  });
}

/** GPS readings are supplied by the device and are not proof against spoofing. */
export async function respondExperienceAttendance(requestId: string, memberId: string, response: { present: false } | { present: true; latitude: number; longitude: number; accuracyMeters: number; measuredAt: number }, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    // Every response writes the request, serializing it against final redemption.
    const request = await ExperienceRedemptionRequest.findOneAndUpdate({ _id: requestId, eligibleMembers: memberId, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: now } }, { $set: { status: "AWAITING_APPROVAL" } }, { new: true, session });
    if (!request) throw unavailable();
    const booking = await ExperienceBooking.findOne({ _id: request.booking, status: "confirmed", confirmedMembers: memberId }).session(session);
    const coupon = await ExperienceCoupon.exists({ _id: request.coupon, activeRequest: request._id, status: "REDEMPTION_PENDING", validUntil: { $gt: now } }).session(session);
    const branch = await ExperienceBranch.findOne({ _id: request.branchId, active: true }).session(session);
    if (!booking || !coupon || !branch) throw unavailable();
    await requireCurrentExperienceMembers(booking.activity, request.eligibleMembers.map(String), session, booking.membershipRevision);
    const terms = termsSchema.parse(booking.terms);
    let status: "ABSENT" | "PRESENT_VERIFIED" | "LOCATION_FAILED" = "ABSENT";
    if (response.present) {
      const { latitude, longitude, accuracyMeters, measuredAt } = response;
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw unavailable();
      const radians = (degrees: number) => degrees * Math.PI / 180;
      const latDiff = radians(latitude - branch.latitude), lonDiff = radians(longitude - branch.longitude);
      const a = Math.sin(latDiff / 2) ** 2 + Math.cos(radians(latitude)) * Math.cos(radians(branch.latitude)) * Math.sin(lonDiff / 2) ** 2;
      const distanceMeters = 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
      status = isLocationEligible({ distanceMeters, accuracyMeters, measuredAt, now: +now, radiusMeters: terms.radiusMeters, maxAccuracyMeters: terms.maxAccuracyMeters, maxAgeMs: terms.maxAgeMs }) ? "PRESENT_VERIFIED" : "LOCATION_FAILED";
    }
    const update = status === "PRESENT_VERIFIED" ? { $set: { status, method: "location" } } : { $set: { status }, $unset: { method: "" } };
    const row = await ExperienceAttendance.findOneAndUpdate({ request: request._id, member: memberId }, update, { new: true, session });
    if (!row) throw unavailable();
    const rows = await ExperienceAttendance.find({ request: request._id }).session(session).lean();
    if (verifiedAttendance(request.eligibleMembers.map(String), rows.map((item) => ({ memberId: String(item.member), status: item.status as AttendanceStatus }))) >= request.requiredAttendance) {
      request.status = "APPROVAL_THRESHOLD_MET"; await request.save({ session });
    }
    return { status, thresholdMet: request.status === "APPROVAL_THRESHOLD_MET" };
  });
}

/** Finalize only after authorized staff confirm; no client-provided amounts are trusted.
 * Attendance updates must also write the request document in their transaction, so a
 * concurrent change conflicts with this completion rather than slipping through. */
export async function completeExperienceRedemption(requestId: string, staffId: string, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const request = await ExperienceRedemptionRequest.findOneAndUpdate(
      { _id: requestId, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] }, expiresAt: { $gt: now } },
      { $set: { status: "COMPLETED" } }, { new: true, session },
    );
    if (!request) {
      const prior = await ExperienceRedemption.findOne({ request: requestId }).session(session);
      if (prior && await canManageBranch(staffId, prior.branchId, session)) return prior;
      throw unavailable();
    }
    if (!(await canManageBranch(staffId, request.branchId, session))) throw unavailable();
    const booking = await ExperienceBooking.findOne({ _id: request.booking, branchId: request.branchId, status: "confirmed" }).session(session);
    const coupon = await ExperienceCoupon.findOne({ _id: request.coupon, booking: request.booking, status: "REDEMPTION_PENDING", activeRequest: request._id, validFrom: { $lte: now }, validUntil: { $gt: now } }).session(session);
    if (!booking || !coupon) throw unavailable();
    const members = request.eligibleMembers.map(String);
    await requireCurrentExperienceMembers(booking.activity, members, session, booking.membershipRevision);
    if (members.length !== booking.confirmedMembers.length || members.some((id) => !booking.confirmedMembers.some((member) => String(member) === id))) throw unavailable();
    requiredAttendance(members, request.requiredAttendance, false);
    const rows = await ExperienceAttendance.find({ request: request._id }).session(session).lean();
    const count = verifiedAttendance(members, rows.map((row) => ({ memberId: String(row.member), status: row.status as AttendanceStatus })));
    if (count < request.requiredAttendance || request.requiredAttendance < 1 || request.requiredAttendance > members.length) throw unavailable();
    const calculation = calculateRedemption(request.billSnapshot as Parameters<typeof calculateRedemption>[0]);
    coupon.status = "REDEEMED";
    coupon.activeRequest = null;
    await coupon.save({ session });
    const [result] = await ExperienceRedemption.create([{ coupon: coupon._id, request: request._id, booking: booking._id, branchId: request.branchId, staffId, calculation }], { session });
    for (const member of members) await enqueuePush({key:`experience-redeemed:${request._id}`,user:member,actor:staffId,kind:"experience",target:String(booking._id)},session);
    return result;
  });
}
