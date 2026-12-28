import { test } from "node:test";
import assert from "node:assert/strict";
import { commuteSchedule } from "../../mobile/src/features/commuteSchedule.js";

test("commute starts at next selected weekday and ends after selected days if not repeating", () => {
  const now = new Date(2026, 11, 28, 9, 0); // Monday after departure
  const result = commuteSchedule(["Mon", "Wed", "Fri"], "08:00", "18:00", false, now);
  assert.equal(result.startsAt.getDay(), 3);
  assert.equal(result.endsAt?.getDay(), 1);
  assert.equal(result.endsAt?.getHours(), 18);
});
test("weekly commute has no fixed end and accommodates overnight return", () => {
  const now = new Date(2026, 11, 28, 7, 0);
  const recurring = commuteSchedule(["Mon"], "08:00", "06:00", true, now);
  assert.equal(recurring.startsAt.getDay(), 1);
  assert.equal(recurring.endsAt, undefined);
  const single = commuteSchedule(["Mon"], "08:00", "06:00", false, now);
  assert.equal(single.endsAt?.getDay(), 2);
});
