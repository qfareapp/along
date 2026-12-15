import { after, before, test, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import sharp from "sharp";
import { MongoMemoryServer } from "mongodb-memory-server";
import { RekognitionClient, DetectFacesCommand } from "@aws-sdk/client-rekognition";

process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.PHOTO_STORAGE = "mongodb";
process.env.PHOTO_MATCH_ENABLED = "true";
const { createApp } = await import("./app.js");
const { User, Profile, ProfilePhoto } = await import("./models.js");
const { tokens } = await import("./auth.js");
const { config } = await import("./config.js");
const { requireVerifiedIdentity } = await import("./identity-required.js");
let db: MongoMemoryServer;
let token: string;
let userId: string;
let mainId: string;
let image: Buffer;
let score = 99.5;
let calls = 0;
let failAws = false;
let faceCount = 1;
before(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  const user = await User.create({ name: "Member", email: "photo-match@example.test", passwordHash: "fixture", birthDate: "1997-01-01" });
  userId = String(user._id);
  token = (await tokens(userId)).accessToken;
  image = await sharp({ create: { width: 150, height: 150, channels: 3, background: "red" } }).jpeg().toBuffer();
  const main = await ProfilePhoto.create({ owner: userId, bytes: image, contentType: "image/jpeg" });
  mainId = String(main._id);
  await Profile.create({ user: userId, photos: [mainId] });
  mock.method(RekognitionClient.prototype, "send", (async (command: unknown) => {
    calls++;
    if (failAws) throw new Error("AWS unavailable");
    return command instanceof DetectFacesCommand ? { FaceDetails: Array.from({ length: faceCount }, () => ({})) } : { FaceMatches: [{ Similarity: score }], UnmatchedFaces: [] };
  }) as typeof RekognitionClient.prototype.send);
}, { timeout: 180000 });
after(async () => { mock.restoreAll(); await mongoose.disconnect(); if (db) await db.stop(); });

test("comparison requires authentication and explicit consent", async () => {
  const app = createApp();
  assert.equal((await request(app).post("/api/v1/profile/photo-match").attach("photo", image, "selfie.jpg")).status, 401);
  assert.equal((await request(app).post("/api/v1/profile/photo-match").auth(token, { type: "bearer" }).attach("photo", image, "selfie.jpg")).status, 400);
  assert.equal(calls, 0);
});

test("match applies only to the current main photo and changing it clears the badge", async () => {
  const app = createApp();
  const response = await request(app).post("/api/v1/profile/photo-match").auth(token, { type: "bearer" }).set("X-Photo-Match-Consent", "yes").attach("photo", image, "selfie.jpg");
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.data.matched, true);
  assert.equal((await Profile.findOne({ user: userId }))?.photoMatchedId, mainId);
  await assert.doesNotReject(requireVerifiedIdentity(userId));
  const other = await ProfilePhoto.create({ owner: userId, bytes: image, contentType: "image/jpeg" });
  await Profile.updateOne({ user: userId }, { $push: { photos: String(other._id) } });
  assert.equal((await request(app).post(`/api/v1/profile/photos/${other._id}/main`).auth(token, { type: "bearer" })).status, 200);
  assert.equal((await Profile.findOne({ user: userId }))?.photoMatchedId, null);
  await assert.rejects(requireVerifiedIdentity(userId), { status: 403 });
});

test("a low similarity does not give a badge", async () => {
  score = 40;
  const result = await request(createApp()).post("/api/v1/profile/photo-match").auth(token, { type: "bearer" }).set("X-Photo-Match-Consent", "yes").attach("photo", image, "selfie.jpg");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.matched, false);
  assert.equal((await Profile.findOne({ user: userId }))?.photoMatchedId, null);
});

test("disabled service and AWS errors cannot issue a badge", async () => {
  const app = createApp();
  config.PHOTO_MATCH_ENABLED = false;
  const disabled = await request(app).post("/api/v1/profile/photo-match").auth(token, { type: "bearer" }).set("X-Photo-Match-Consent", "yes").attach("photo", image, "selfie.jpg");
  assert.equal(disabled.status, 503);
  config.PHOTO_MATCH_ENABLED = true;
  failAws = true;
  const failed = await request(app).post("/api/v1/profile/photo-match").auth(token, { type: "bearer" }).set("X-Photo-Match-Consent", "yes").attach("photo", image, "selfie.jpg");
  assert.equal(failed.status, 503);
  assert.equal((await Profile.findOne({ user: userId }))?.photoMatchedId, null);
});

test("photos containing multiple faces do not earn a match", async () => {
  failAws = false;
  faceCount = 2;
  const result = await request(createApp()).post("/api/v1/profile/photo-match").auth(token, { type: "bearer" }).set("X-Photo-Match-Consent", "yes").attach("photo", image, "selfie.jpg");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.matched, false);
  assert.equal((await Profile.findOne({ user: userId }))?.photoMatchedId, null);
});
