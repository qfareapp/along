import mongoose from "mongoose";
import crypto from "node:crypto";
import { config } from "./config.js";
import { Activity, ActivityInterest } from "./models.js";
import { ExperienceBooking, ExperienceBookingProposal, ExperienceBranch, ExperienceBranchStaff, ExperienceCoupon, ExperienceOffer, ExperienceEvent, ExperienceRedemptionRequest } from "./experience-models.js";
import { requiredAttendance } from "./experience-redemption.js";
import { termsSchema } from "./experience-redemption-service.js";
import { requireVerifiedIdentity } from "./identity-required.js";
import { requireCurrentExperienceMembers } from "./experience-eligibility.js";
import { canManageBranch } from "./experience-staff-access.js";
import { enqueuePush } from "./push.js";

const unavailable = () => Object.assign(new Error("Booking unavailable or requirements not met."), { status: 409 });
function codeFor(couponId: string) {
  if (!config.JWT_SECRET) throw Object.assign(new Error("Coupon service is unavailable."), { status: 503 });
  return crypto.createHmac("sha256", config.JWT_SECRET).update(`experience-coupon:${couponId}`).digest("base64url").slice(0, 24);
}

/** Only an organizer can request a booking for their own live group plan. */
export async function requestExperienceBooking(activityId: string, offerId: string, organizerId: string, startsAt: Date, endsAt: Date, now = new Date()) {
  if (!Number.isFinite(+startsAt) || !Number.isFinite(+endsAt) || +startsAt <= +now || +endsAt <= +startsAt || +endsAt - +startsAt > 86400000) throw unavailable();
  return mongoose.connection.transaction(async (session) => {
    const activity = await Activity.findOne({ _id: activityId, creator: organizerId, activityType: "group", status: "active", ownerState: "live" }).session(session);
    const offer = await ExperienceOffer.findOne({ _id: offerId, active: true }).session(session);
    if (!activity || !offer || !(await ExperienceBranch.exists({ _id: offer.branchId, active: true }).session(session))) throw unavailable();
    if (!activity.experienceEvent) await requireVerifiedIdentity(organizerId);
    if (activity.experienceEvent || offer.event) {
      if (!activity.experienceEvent || !offer.event || String(activity.experienceEvent) !== String(offer.event)) throw unavailable();
      const event = await ExperienceEvent.findOneAndUpdate({ _id: offer.event, active: true, reviewStatus: "PUBLISHED", branchId: offer.branchId, attendees: organizerId, startsAt: { $lte: startsAt }, endsAt: { $gte: endsAt } }, { $inc: { hangoutRevision: 1 } }, { new: true, session });
      if (!event) throw unavailable();
    }
    termsSchema.parse(offer.terms);
    const [proposal] = await ExperienceBookingProposal.create([{ activity: activity._id, offer: offer._id, organizer: organizerId, branchId: offer.branchId, startsAt, endsAt }], { session });
    return proposal!;
  });
}

/** Restaurant confirmation snapshots accepted plan members and the current offer. */
export async function confirmExperienceBooking(proposalId: string, staffId: string, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const proposal = await ExperienceBookingProposal.findOneAndUpdate({ _id: proposalId, status: "pending", startsAt: { $gt: now } }, { $set: { status: "confirmed" } }, { new: true, session });
    if (!proposal || !(await canManageBranch(staffId, proposal.branchId, session))) throw unavailable();
    const offer = await ExperienceOffer.findOne({ _id: proposal.offer, branchId: proposal.branchId, active: true }).session(session);
    const activity = await Activity.findOneAndUpdate({ _id: proposal.activity, creator: proposal.organizer, status: "active", ownerState: "live", activityType: "group" }, { $inc: { groupChatRevision: 1 } }, { new: true, session }).select("+groupChatRevision");
    if (!offer || !activity || !(await ExperienceBranch.exists({ _id: proposal.branchId, active: true }).session(session))) throw unavailable();
    const terms = termsSchema.parse(offer.terms);
    const accepted = await ActivityInterest.find({ activity: activity._id, status: "accepted" }).select("user").session(session).lean();
    const members = [String(activity.creator), ...accepted.map((row) => String(row.user)).filter((id) => id !== String(activity.creator))];
    requiredAttendance(members, terms.minimumAttendance, terms.requireAll);
    await requireCurrentExperienceMembers(activity._id, members, session);
    if (activity.experienceEvent || offer.event) {
      if (!activity.experienceEvent || !offer.event || String(activity.experienceEvent) !== String(offer.event)) throw unavailable();
      const event = await ExperienceEvent.findOneAndUpdate({ _id: offer.event, active: true, reviewStatus: "PUBLISHED", startsAt: { $lte: proposal.startsAt }, endsAt: { $gte: proposal.endsAt } }, { $inc: { hangoutRevision: 1 } }, { new: true, session });
      if (!event) throw unavailable();
      const overlaps = await ExperienceBooking.find({ event: event._id, status: "confirmed", startsAt: { $lt: proposal.endsAt }, endsAt: { $gt: proposal.startsAt } }).select("confirmedMembers startsAt endsAt").session(session).lean();
      const changes = overlaps.flatMap((booking) => [{ at: Math.max(+booking.startsAt, +proposal.startsAt), seats: booking.confirmedMembers.length }, { at: Math.min(+booking.endsAt, +proposal.endsAt), seats: -booking.confirmedMembers.length }]).sort((a,b) => a.at - b.at || a.seats - b.seats);
      let occupied = members.length;
      if (occupied > event.capacity) throw unavailable();
      for (const change of changes) { occupied += change.seats; if (occupied > event.capacity) throw unavailable(); }
    }
    const [booking] = await ExperienceBooking.create([{ activity: activity._id, ...(offer.event ? { event: offer.event } : {}), branchId: proposal.branchId, confirmedMembers: members, membershipRevision: activity.groupChatRevision, startsAt: proposal.startsAt, endsAt: proposal.endsAt, terms }], { session });
    const couponId = new mongoose.Types.ObjectId();
    const code = codeFor(String(couponId));
    await ExperienceCoupon.create([{ _id: couponId, booking: booking!._id, codeHash: crypto.createHash("sha256").update(code).digest("hex"), validFrom: proposal.startsAt, validUntil: proposal.endsAt }], { session });
    for (const member of members) await enqueuePush({key:`experience-booking:${booking!._id}`,user:member,actor:staffId,kind:"experience",target:String(booking!._id)},session);
    return { bookingId: String(booking!._id), couponId: String(couponId) };
  });
}

export async function getExperienceCoupon(bookingId: string, memberId: string) {
  const booking = await ExperienceBooking.findOne({ _id: bookingId, confirmedMembers: memberId, status: "confirmed" }).lean();
  if (!booking) throw unavailable();
  const activity = await Activity.findOne({ _id: booking.activity, status: "active" }).select("creator").lean();
  if (!activity || (String(activity.creator) !== memberId && !(await ActivityInterest.exists({ activity: booking.activity, user: memberId, status: "accepted" })))) throw unavailable();
  const coupon = await ExperienceCoupon.findOne({ booking: booking._id }).lean();
  if (!coupon) throw unavailable();
  return { couponId: String(coupon._id), code: codeFor(String(coupon._id)), status: coupon.status, validFrom: coupon.validFrom, validUntil: coupon.validUntil };
}

/** Cancelling closes pending approvals; completed redemptions are immutable. */
export async function cancelExperienceBooking(proposalId: string, organizerId: string) {
  return mongoose.connection.transaction(async (session) => {
    const proposal = await ExperienceBookingProposal.findOneAndUpdate({ _id: proposalId, organizer: organizerId, status: { $in: ["pending", "confirmed"] } }, { $set: { status: "cancelled" } }, { new: true, session });
    if (!proposal) throw unavailable();
    const booking = await ExperienceBooking.findOne({ activity: proposal.activity, status: "confirmed" }).session(session);
    if (booking) {
      const coupon = await ExperienceCoupon.findOne({ booking: booking._id }).session(session);
      if (coupon?.status === "REDEEMED") throw unavailable();
      if (coupon) { coupon.status = "CANCELLED"; coupon.activeRequest = null; await coupon.save({ session }); }
      await ExperienceRedemptionRequest.updateMany({ booking: booking._id, status: { $in: ["AWAITING_APPROVAL", "APPROVAL_THRESHOLD_MET"] } }, { $set: { status: "CANCELLED" } }, { session });
      booking.status = "cancelled"; await booking.save({ session });
    }
  });
}
