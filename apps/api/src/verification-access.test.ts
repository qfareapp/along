import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.PHOTO_STORAGE = "mongodb";
process.env.EMAIL_VERIFICATION_REQUIRED = "false";
const { createApp } = await import("./app.js");
const { User, Profile, Category, Activity } = await import("./models.js");
const { Community } = await import("./community-models.js");
const { eligibleProfile } = await import("./test-fixtures.js");
const { tokens } = await import("./auth.js");
let db: MongoMemoryReplSet;
let userId: string, ownerId: string, token: string, communityId: string, activityId: string;
const app = createApp();
before(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri());
  const user = await User.create({ name: "Member", email: "verify-test@example.test", passwordHash: "fixture", birthDate: "1997-01-01" });
  const owner = await User.create({ name: "Owner", email: "verify-owner@example.test", passwordHash: "fixture", birthDate: "1997-01-01", identityVerified: true });
  userId = String(user._id); ownerId = String(owner._id);
  await eligibleProfile(user._id); await eligibleProfile(owner._id);
  token = (await tokens(userId)).accessToken;
  const community = await Community.create({ name: "Test Community", slug: "test-group", description: "Test group", category: "food" });
  communityId = String(community._id);
  await Category.create({ slug: "food", name: "Food", active: true });
  const activity = await Activity.create({ creator: ownerId, type: "together", activityType: "group", title: "Test plan", description: "A test plan for members", category: "food", zone: "Kolkata", startsAt: new Date(Date.now() + 86400000), status: "active", ownerState: "live", community: community._id, capacity: 5 });
  activityId = String(activity._id);
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); if (db) await db.stop(); });
const post = (url: string, body: object = {}) => request(app).post(`/api/v1${url}`).auth(token, { type: "bearer" }).send(body);

test("unverified users can join and browse groups but cannot send messages or create or join plans", async () => {
  assert.equal((await post(`/communities/${communityId}/join`)).status, 200);
  assert.equal((await request(app).get(`/api/v1/communities/${communityId}`).auth(token, { type: "bearer" })).status, 200);
  assert.equal((await post(`/communities/${communityId}/messages`, { text: "Hello", clientId: "verification-test-1" })).status, 403);
  assert.equal((await post("/activities", {})).status, 403);
  assert.equal((await post(`/activities/${activityId}/interests`)).status, 403);
});

test("unverified users can use discovery and Vibe Check", async () => {
  const check = await request(app).get("/api/v1/vibe-checks/mine").auth(token, { type: "bearer" });
  assert.equal(check.status, 200, JSON.stringify(check.body));
  const swipe = await post(`/discovery/${ownerId}/action`, { action: "like" });
  assert.equal(swipe.status, 200, JSON.stringify(swipe.body));
});

test("a current photo match allows group messages and joining a plan", async () => {
  const profile = await Profile.findOne({ user: userId });
  await Profile.updateOne({ user: userId }, { $set: { photoMatchedId: profile!.photos[0] } });
  const result = await post(`/communities/${communityId}/messages`, { text: "Hello", clientId: "verification-test-2" });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const interest = await post(`/activities/${activityId}/interests`);
  assert.equal(interest.status, 201, JSON.stringify(interest.body));
});

test("removing the current photo match removes group participation access", async () => {
  await Profile.updateOne({ user: userId }, { $unset: { photoMatchedId: "" } });
  const result = await post(`/communities/${communityId}/messages`, { text: "Hello again", clientId: "verification-test-3" });
  assert.equal(result.status, 403);
});
