import { Profile, ProfilePhoto, User } from "./models.js";

export async function requireVerifiedIdentity(userId: string): Promise<void> {
  const user = await User.findOne({ _id: userId, status: "active" }).select("identityVerified").lean();
  if (user?.identityVerified) return;
  if (user) {
    const profile = await Profile.findOne({ user: userId }).select("photos photoMatchedId").lean();
    const photoId = profile?.photoMatchedId;
    if (photoId && profile?.photos?.[0] === photoId && await ProfilePhoto.exists({ _id: photoId, owner: userId })) return;
  }
  throw Object.assign(new Error("Match your selfie to your main profile photo before creating or joining plans or participating in group activities."), { status: 403, apiCode: "IDENTITY_REQUIRED" });
}
