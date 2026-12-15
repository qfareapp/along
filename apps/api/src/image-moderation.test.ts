import { after, before, test, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { RekognitionClient } from "@aws-sdk/client-rekognition";

process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.PHOTO_STORAGE = "mongodb";
process.env.EMAIL_VERIFICATION_REQUIRED = "false";
process.env.IMAGE_MODERATION_ENABLED = "true";
const { createApp } = await import("./app.js");
const { User, ProfilePhoto } = await import("./models.js");
const { SocialMoment } = await import("./social-models.js");
const { eligibleProfile } = await import("./test-fixtures.js");
const { tokens } = await import("./auth.js");
const { moderateImage } = await import("./image-moderation.js");
let db: MongoMemoryReplSet;
let image: Buffer;
let access: string;
let owner: string;
let mode: "clean" | "explicit" | "nonexplicit" | "fail" | "missing" = "clean";
before(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri());
  const user = await User.create({ name: "Test User", email: "moderation@example.test", passwordHash: "fixture", birthDate: "1997-01-01" });
  owner = String(user._id);
  await eligibleProfile(user._id);
  access = (await tokens(owner)).accessToken;
  image = await sharp({ create: { width: 50, height: 50, channels: 3, background: "red" } }).jpeg().toBuffer();
  mock.method(RekognitionClient.prototype, "send", (async () => {
    if (mode === "fail") throw new Error("AWS unavailable");
    if (mode === "missing") return {};
    return { ModerationLabels: mode === "explicit" ? [{ Name: "Explicit", Confidence: 90 }] : mode === "nonexplicit" ? [{ Name: "Non-Explicit Nudity", Confidence: 80 }] : [] };
  }) as typeof RekognitionClient.prototype.send);
}, { timeout: 180000 });
after(async () => { mock.restoreAll(); await mongoose.disconnect(); if (db) await db.stop(); });

test("explicit and non-explicit nudity are blocked, and provider errors fail closed", async () => {
  for (const candidate of ["explicit", "nonexplicit", "fail", "missing"] as const) {
    mode = candidate;
    await assert.rejects(() => moderateImage(image, image), { status: candidate === "fail" || candidate === "missing" ? 503 : 400 });
  }
  mode = "clean";
  await moderateImage(image, image);
});

test("blocked profile and social images never create published records", async () => {
  mode = "explicit";
  const app = createApp();
  const beforePhotos = await ProfilePhoto.countDocuments({ owner });
  const profile = await request(app).post("/api/v1/profile/photos").auth(access, { type: "bearer" }).set("X-Image-Moderation-Consent", "yes").attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(profile.status, 400, JSON.stringify(profile.body));
  assert.equal(await ProfilePhoto.countDocuments({ owner }), beforePhotos);
  const social = await request(app).post("/api/v1/social/moments").auth(access, { type: "bearer" }).set("X-Image-Moderation-Consent", "yes").field("payload", JSON.stringify({ type: "photo", audience: "discover" })).attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(social.status, 400, JSON.stringify(social.body));
  assert.equal(await SocialMoment.countDocuments({ author: owner }), 0);
});

test("uploads cannot proceed without consent when moderation is enabled", async () => {
  mode = "clean";
  const app = createApp();
  const profile = await request(app).post("/api/v1/profile/photos").auth(access, { type: "bearer" }).attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(profile.status, 400);
  const social = await request(app).post("/api/v1/social/moments").auth(access, { type: "bearer" }).field("payload", JSON.stringify({ type: "photo", audience: "discover" })).attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(social.status, 400);
  assert.equal(await SocialMoment.countDocuments({ author: owner }), 0);
});

test("provider outage prevents profile and social photos from being published", async () => {
  mode = "fail";
  const app = createApp();
  const beforePhotos = await ProfilePhoto.countDocuments({ owner });
  const profile = await request(app).post("/api/v1/profile/photos").auth(access, { type: "bearer" }).set("X-Image-Moderation-Consent", "yes").attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(profile.status, 503);
  assert.equal(await ProfilePhoto.countDocuments({ owner }), beforePhotos);
  const social = await request(app).post("/api/v1/social/moments").auth(access, { type: "bearer" }).set("X-Image-Moderation-Consent", "yes").field("payload", JSON.stringify({ type: "photo", audience: "discover" })).attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(social.status, 503);
  assert.equal(await SocialMoment.countDocuments({ author: owner }), 0);
});

test("a clean profile photo can be uploaded after consent", async () => {
  mode = "clean";
  const result = await request(createApp()).post("/api/v1/profile/photos").auth(access, { type: "bearer" }).set("X-Image-Moderation-Consent", "yes").attach("photo", image, { filename: "photo.jpg", contentType: "image/jpeg" });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.ok(result.body.data.id);
});
