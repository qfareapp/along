import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { ExperienceAttendance, ExperienceBooking, ExperienceBranch, ExperienceBranchStaff, ExperienceCoupon, ExperienceRedemption, ExperienceRedemptionRequest } from "./experience-models.js";
import { completeExperienceRedemption, respondExperienceAttendance, startExperienceRedemption, requestExperienceFallback, issueExperienceFallbackPin, confirmExperienceFallbackPin } from "./experience-redemption-service.js";
import { config } from "./config.js";
import { Activity, ActivityInterest, User } from "./models.js";

let db: MongoMemoryReplSet;
const id = () => new mongoose.Types.ObjectId();
async function planFor(members: mongoose.Types.ObjectId[]) {
  for (const member of members) await User.create({ _id: member, name: "Member", email: `${member}@example.test`, passwordHash: "fixture", birthDate: "1997-01-01", identityVerified: true });
  const plan = await Activity.create({ creator: members[0], activityType: "group", type: "together", title: "Coffee", description: "Coffee", category: "food", zone: "Kolkata", startsAt: new Date(Date.now() + 3600000), status: "active", ownerState: "live" });
  for (const member of members.slice(1)) await ActivityInterest.create({ activity: plan._id, user: member, status: "accepted" });
  return plan._id;
}
before(async () => { db = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); await mongoose.connect(db.getUri()); await Promise.all([ExperienceBooking.init(), ExperienceCoupon.init(), ExperienceRedemptionRequest.init(), ExperienceAttendance.init(), ExperienceRedemption.init(), ExperienceBranchStaff.init()]); }, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); if (db) await db.stop(); });

test("only branch staff can complete an eligible coupon, once, using stored amounts", async () => {
  const branchId = id(), staff = id(), stranger = id(), members = [id(), id(), id()];
  await ExperienceBranch.create({ _id: branchId, name: "Test branch", latitude: 22.57, longitude: 88.36 });
  const booking = await ExperienceBooking.create({ activity: await planFor(members), branchId, confirmedMembers: members, startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 60000), terms: { example: true } });
  const coupon = await ExperienceCoupon.create({ booking: booking._id, codeHash: id().toString(), validFrom: new Date(Date.now() - 1000), validUntil: new Date(Date.now() + 60000), status: "REDEMPTION_PENDING" });
  const request = await ExperienceRedemptionRequest.create({ coupon: coupon._id, booking: booking._id, branchId, staffId: staff, eligibleMembers: members, requiredAttendance: 3, billSnapshot: { totalMinor: 300000, eligibleMinor: 180000, discountBasisPoints: 1000, commissionBasisPoints: 500 }, expiresAt: new Date(Date.now() + 30000), status: "AWAITING_APPROVAL" });
  coupon.activeRequest = request._id; await coupon.save();
  await ExperienceBranchStaff.create({ branchId, user: staff });
  for (const member of members) await ExperienceAttendance.create({ request: request._id, member, status: "PRESENT_VERIFIED", method: "location" });
  await assert.rejects(completeExperienceRedemption(String(request._id), String(stranger)));
  assert.equal((await ExperienceCoupon.findById(coupon._id))?.status, "REDEMPTION_PENDING");
  const results = await Promise.all([completeExperienceRedemption(String(request._id), String(staff)), completeExperienceRedemption(String(request._id), String(staff))]);
  assert.equal(String(results[0]?._id), String(results[1]?._id));
  assert.equal(await ExperienceRedemption.countDocuments({ coupon: coupon._id }), 1);
  assert.equal((await ExperienceCoupon.findById(coupon._id))?.status, "REDEEMED");
  assert.equal(results[0]?.calculation.discountMinor, 18000);
});

test("staff starts approval and only confirmed members with a valid location count", async () => {
  const staff = id(), outsider = id(), members = [id(), id(), id()];
  const branch = await ExperienceBranch.create({ name: "Cafe", latitude: 22.57, longitude: 88.36 });
  const booking = await ExperienceBooking.create({ activity: await planFor(members), branchId: branch._id, confirmedMembers: members, startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 60000), terms: { minimumAttendance: 2, requireAll: false, discountBasisPoints: 1000, commissionBasisPoints: 500, radiusMeters: 100, maxAccuracyMeters: 75, maxAgeMs: 60000, approvalMs: 60000, allowFallback: true } });
  const coupon = await ExperienceCoupon.create({ booking: booking._id, codeHash: id().toString(), validFrom: new Date(Date.now() - 1000), validUntil: new Date(Date.now() + 60000) });
  await ExperienceBranchStaff.create({ branchId: branch._id, user: staff });
  await assert.rejects(startExperienceRedemption(String(coupon._id), String(outsider), { totalMinor: 300000, eligibleMinor: 180000 }));
  assert.equal((await ExperienceCoupon.findById(coupon._id))?.status, "GENERATED");
  const request = await startExperienceRedemption(String(coupon._id), String(staff), { totalMinor: 300000, eligibleMinor: 180000 });
  const response = { present: true as const, latitude: 22.57, longitude: 88.36, accuracyMeters: 10, measuredAt: Date.now() };
  await assert.rejects(respondExperienceAttendance(String(request._id), String(outsider), response));
  assert.equal((await respondExperienceAttendance(String(request._id), String(members[0]), response)).thresholdMet, false);
  assert.equal((await respondExperienceAttendance(String(request._id), String(members[1]), response)).thresholdMet, true);
  assert.equal((await respondExperienceAttendance(String(request._id), String(members[0]), { present: false })).thresholdMet, false);
  await assert.rejects(completeExperienceRedemption(String(request._id), String(staff)));
  config.JWT_SECRET = "test-secret-for-redemption-only-0123456789";
  await requestExperienceFallback(String(request._id), String(members[0]));
  await assert.rejects(issueExperienceFallbackPin(String(request._id), String(members[0]), String(outsider)));
  const { pin } = await issueExperienceFallbackPin(String(request._id), String(members[0]), String(staff));
  const wrong = pin === "000000" ? "000001" : "000000";
  assert.deepEqual(await confirmExperienceFallbackPin(String(request._id), String(members[0]), wrong), { verified: false });
  assert.deepEqual(await confirmExperienceFallbackPin(String(request._id), String(members[0]), pin), { verified: true });
  await assert.rejects(confirmExperienceFallbackPin(String(request._id), String(members[0]), pin));
  await ActivityInterest.updateOne({ activity: booking.activity, user: members[1] }, { $set: { status: "cancelled" } });
  await Activity.updateOne({ _id: booking.activity }, { $inc: { groupChatRevision: 1 } });
  await assert.rejects(completeExperienceRedemption(String(request._id), String(staff)));
  await ActivityInterest.updateOne({ activity: booking.activity, user: members[1] }, { $set: { status: "accepted" } });
  await Activity.updateOne({ _id: booking.activity }, { $inc: { groupChatRevision: 1 } });
  await assert.rejects(completeExperienceRedemption(String(request._id), String(staff)));
});

test("expired approval can be replaced while the coupon is still valid", async () => {
  const staff = id(), members = [id(), id()];
  const branch = await ExperienceBranch.create({ name: "Cafe", latitude: 22.57, longitude: 88.36 });
  const booking = await ExperienceBooking.create({ activity: await planFor(members), branchId: branch._id, confirmedMembers: members, startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 180000), terms: { minimumAttendance: 2, requireAll: false, discountBasisPoints: 1000, commissionBasisPoints: 0, radiusMeters: 100, maxAccuracyMeters: 75, maxAgeMs: 60000, approvalMs: 30000 } });
  const coupon = await ExperienceCoupon.create({ booking: booking._id, codeHash: id().toString(), validFrom: new Date(Date.now() - 1000), validUntil: new Date(Date.now() + 180000) });
  await ExperienceBranchStaff.create({ branchId: branch._id, user: staff });
  const first = await startExperienceRedemption(String(coupon._id), String(staff), { totalMinor: 10000, eligibleMinor: 10000 });
  await ExperienceRedemptionRequest.updateOne({ _id: first._id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
  const second = await startExperienceRedemption(String(coupon._id), String(staff), { totalMinor: 10000, eligibleMinor: 10000 });
  assert.notEqual(String(first._id), String(second._id));
  assert.equal((await ExperienceRedemptionRequest.findById(first._id))?.status, "EXPIRED");
  await assert.rejects(respondExperienceAttendance(String(first._id), String(members[0]), { present: false }));
});
