import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateRedemption, isLocationEligible, requiredAttendance, verifiedAttendance } from "./experience-redemption.js";

test("attendance counts unique confirmed members only and supports both policies", () => {
  const members = ["a", "b", "c", "d", "e"];
  assert.equal(requiredAttendance(members, 3, false), 3);
  assert.equal(requiredAttendance(members, 3, true), 5);
  assert.equal(verifiedAttendance(members, [{ memberId: "a", status: "PRESENT_VERIFIED" }, { memberId: "b", status: "FALLBACK_VERIFIED" }, { memberId: "c", status: "ABSENT" }]), 2);
  assert.throws(() => verifiedAttendance(members, [{ memberId: "a", status: "PRESENT_VERIFIED" }, { memberId: "a", status: "FALLBACK_VERIFIED" }]));
  assert.throws(() => verifiedAttendance(members, [{ memberId: "outsider", status: "PRESENT_VERIFIED" }]));
  assert.throws(() => requiredAttendance(members, 6, false));
});

test("discount and commission use minor units with limits and deterministic rounding", () => {
  assert.deepEqual(calculateRedemption({ totalMinor: 300000, eligibleMinor: 180000, discountBasisPoints: 1000, commissionBasisPoints: 500 }), { discountMinor: 18000, finalEligibleMinor: 162000, commissionMinor: 8100 });
  assert.equal(calculateRedemption({ totalMinor: 101, eligibleMinor: 101, discountBasisPoints: 5000, commissionBasisPoints: 0, capMinor: 20 }).discountMinor, 20);
  assert.throws(() => calculateRedemption({ totalMinor: 100, eligibleMinor: 101, discountBasisPoints: 1, commissionBasisPoints: 0 }));
  assert.throws(() => calculateRedemption({ totalMinor: 100, eligibleMinor: 100, discountBasisPoints: 10001, commissionBasisPoints: 0 }));
});

test("location requires fresh, accurate readings entirely within the allowed radius", () => {
  const reading = { distanceMeters: 20, accuracyMeters: 50, measuredAt: 100000, now: 120000, radiusMeters: 100, maxAccuracyMeters: 75, maxAgeMs: 60000 };
  assert.equal(isLocationEligible(reading), true);
  assert.equal(isLocationEligible({ ...reading, accuracyMeters: 85 }), false);
  assert.equal(isLocationEligible({ ...reading, distanceMeters: 60 }), false);
  assert.equal(isLocationEligible({ ...reading, now: 161000 }), false);
  assert.equal(isLocationEligible({ ...reading, measuredAt: 120001 }), false);
});
