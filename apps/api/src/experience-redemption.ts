/** Pure validation and calculation rules for sponsored experience redemption.
 * These rules do not authorize users or perform database writes. */
export type AttendanceStatus = "PENDING" | "PRESENT_VERIFIED" | "FALLBACK_VERIFIED" | "ABSENT" | "LOCATION_FAILED" | "FALLBACK_REQUIRED" | "REVOKED";
export type Attendance = { memberId: string; status: AttendanceStatus };

function integer(value: number, name: string, max = Number.MAX_SAFE_INTEGER): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > max)
    throw new Error(`${name} must be a non-negative safe integer.`);
}

export function requiredAttendance(members: readonly string[], minimum: number, requireAll: boolean): number {
  if (!members.length || new Set(members).size !== members.length || members.some((id) => !id))
    throw new Error("Confirmed members must be non-empty and unique.");
  integer(minimum, "Minimum attendance");
  if (minimum < 1 || minimum > members.length) throw new Error("Invalid minimum attendance.");
  return requireAll ? members.length : minimum;
}

/** Count only unique confirmed members with successful current responses. */
export function verifiedAttendance(members: readonly string[], responses: readonly Attendance[]): number {
  const eligible = new Set(members);
  const seen = new Set<string>();
  let count = 0;
  for (const response of responses) {
    if (!eligible.has(response.memberId)) throw new Error("Response is not from a confirmed member.");
    if (seen.has(response.memberId)) throw new Error("Duplicate attendance response.");
    seen.add(response.memberId);
    if (response.status === "PRESENT_VERIFIED" || response.status === "FALLBACK_VERIFIED") count++;
  }
  return count;
}

/** Monetary amounts use minor units. Rates use basis points; round half up. */
export function calculateRedemption(input: {
  totalMinor: number; eligibleMinor: number; discountBasisPoints: number;
  commissionBasisPoints: number; minimumMinor?: number; capMinor?: number;
}) {
  const { totalMinor, eligibleMinor, discountBasisPoints, commissionBasisPoints } = input;
  integer(totalMinor, "Total"); integer(eligibleMinor, "Eligible amount");
  integer(discountBasisPoints, "Discount rate", 10000); integer(commissionBasisPoints, "Commission rate", 10000);
  if (input.minimumMinor !== undefined) integer(input.minimumMinor, "Minimum bill");
  if (input.capMinor !== undefined) integer(input.capMinor, "Discount cap");
  if (eligibleMinor > totalMinor) throw new Error("Eligible amount exceeds total bill.");
  if (eligibleMinor < (input.minimumMinor ?? 0)) throw new Error("Minimum bill requirement not met.");
  const roundRate = (amount: number, rate: number) => Number((BigInt(amount) * BigInt(rate) + 5000n) / 10000n);
  const discountMinor = Math.min(roundRate(eligibleMinor, discountBasisPoints), input.capMinor ?? eligibleMinor);
  const finalEligibleMinor = eligibleMinor - discountMinor;
  return { discountMinor, finalEligibleMinor, commissionMinor: roundRate(finalEligibleMinor, commissionBasisPoints) };
}

/** A client-reported location is evidence only, not proof of presence. */
export function isLocationEligible(input: {
  distanceMeters: number; accuracyMeters: number; measuredAt: number; now: number;
  radiusMeters: number; maxAccuracyMeters: number; maxAgeMs: number;
}): boolean {
  const values = Object.values(input);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) return false;
  const age = input.now - input.measuredAt;
  return age >= 0 && age <= input.maxAgeMs && input.accuracyMeters <= input.maxAccuracyMeters &&
    input.distanceMeters + input.accuracyMeters <= input.radiusMeters;
}
