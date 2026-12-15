import type { ClientSession } from "mongoose";
import { Activity, ActivityInterest, Profile, ProfilePhoto, User } from "./models.js";
import { ExperienceEvent } from "./experience-models.js";

/** Check the whole snapshot at each sensitive operation; a changed group must rebook. */
export async function requireCurrentExperienceMembers(activityId: unknown, members: readonly string[], session: ClientSession, expectedRevision?: number) {
  const fail = () => Object.assign(new Error("Booking participants changed or need photo matching. Please rebook."), { status: 409 });
  if (!members.length || new Set(members).size !== members.length) throw fail();
  // Lock the same plan document used by membership transactions, so a concurrent
  // leave or acceptance conflicts with the redemption transaction.
  const activity = await Activity.findOneAndUpdate({ _id: activityId, status: "active", ownerState: "live", activityType: "group" }, { $inc: { experienceGuardRevision: 1 } }, { new: true, session }).select("creator experienceEvent +groupChatRevision").lean();
  if (!activity || !members.includes(String(activity.creator))) throw fail();
  if (activity.experienceEvent && !(await ExperienceEvent.exists({ _id: activity.experienceEvent, active: true, reviewStatus: "PUBLISHED", attendees: { $all: members }, endsAt: { $gt: new Date() } }).session(session))) throw fail();
  if (expectedRevision !== undefined && (activity.groupChatRevision ?? 0) !== expectedRevision) throw fail();
  const accepted = await ActivityInterest.find({ activity: activity._id, status: "accepted" }).select("user").session(session).lean();
  const current = new Set([String(activity.creator), ...accepted.map((row) => String(row.user))]);
  if (current.size !== members.length || members.some((member) => !current.has(member))) throw fail();
  for (const member of members) {
    const user = await User.findOne({ _id: member, status: "active", adminRole: null }).select("identityVerified").session(session).lean();
    if (!user) throw fail();
    if (activity.experienceEvent || user.identityVerified) continue;
    const profile = await Profile.findOne({ user: member }).select("photos photoMatchedId").session(session).lean();
    if (!profile?.photoMatchedId || profile.photos?.[0] !== profile.photoMatchedId || !(await ProfilePhoto.exists({ _id: profile.photoMatchedId, owner: member }).session(session))) throw fail();
  }
}
