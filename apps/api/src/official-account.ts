import crypto from "node:crypto";
import { User } from "./models.js";
export const OFFICIAL_EMAIL = "official@along.invalid";
/** The single, non-loginable "Along" account that authors official announcements. */
export async function officialAuthor() {
  const user = await User.findOneAndUpdate(
    { email: OFFICIAL_EMAIL },
    {
      $setOnInsert: {
        email: OFFICIAL_EMAIL,
        name: "Along",
        // Not a valid password hash, so nobody can ever sign in as this account.
        passwordHash: `!${crypto.randomBytes(32).toString("hex")}`,
        emailVerified: true,
        identityVerified: true,
        businessOnly: true,
        status: "active",
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).select("_id");
  return user!._id;
}
/** The official account's id, or null before the first announcement. */
export async function officialAuthorId() {
  const user = await User.findOne({ email: OFFICIAL_EMAIL }).select("_id").lean();
  return user ? String(user._id) : null;
}
