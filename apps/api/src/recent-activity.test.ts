import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.EMAIL_VERIFICATION_REQUIRED = "false";
const { createApp } = await import("./app.js");
const { User } = await import("./models.js");
const { SocialMoment } = await import("./social-models.js");
const { eligibleProfile } = await import("./test-fixtures.js");
const { tokens } = await import("./auth.js");
const { ensureMatch } = await import("./chat.js");
const app = createApp();
let db: MongoMemoryServer;
const ids: Record<string, string> = {},
  access: Record<string, string> = {};
before(
  async () => {
    db = await MongoMemoryServer.create();
    await mongoose.connect(db.getUri());
    for (const key of ["viewer", "author"]) {
      const u = await User.create({
        name: `Member ${key}`,
        email: `${key}@example.test`,
        passwordHash: "x",
        birthDate: "1998-01-01",
      });
      ids[key] = String(u._id);
      access[key] = (await tokens(ids[key])).accessToken;
      await eligibleProfile(u._id);
    }
  },
  { timeout: 180000 },
);
after(async () => {
  await mongoose.disconnect();
  if (db) await db.stop();
});
test("a profile lists last-24h Moments the viewer may open, and only those", async () => {
  const day = 86400000;
  const base = {
    author: ids.author,
    type: "text",
    expiresAt: new Date(Date.now() + day),
  };
  await SocialMoment.create([
    {
      ...base,
      text: "matches only",
      audience: "matches",
      publishedAt: new Date(),
    },
    {
      ...base,
      text: "discover",
      audience: "discover",
      publishedAt: new Date(),
    },
    { ...base, text: "everyone", audience: "all", publishedAt: new Date() },
    { ...base, text: "only me", audience: "only_me", publishedAt: new Date() },
    {
      ...base,
      text: "yesterday",
      audience: "discover",
      publishedAt: new Date(Date.now() - 2 * day),
    },
  ]);
  const texts = async () =>
    (
      await request(app)
        .get(`/api/v1/discovery/${ids.author}`)
        .auth(access.viewer, { type: "bearer" })
    ).body.data.recent
      .filter((item: { kind: string }) => item.kind === "moment")
      .map((item: { moment: { text: string } }) => item.moment.text)
      .sort();
  assert.deepEqual(await texts(), ["discover", "everyone"]);
  await ensureMatch(ids.viewer, ids.author);
  assert.deepEqual(await texts(), ["discover", "everyone", "matches only"]);
});
