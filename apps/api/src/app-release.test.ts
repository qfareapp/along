import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import request from "supertest";
process.env.NODE_ENV = "test";
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
const { createApp } = await import("./app.js");

test("published versions are public, independent of MongoDB, and invalid values are ignored", async () => {
  const app = createApp();
  process.env.ANDROID_PUBLISHED_VERSION = "1.2.10";
  process.env.IOS_PUBLISHED_VERSION = "invalid";
  const response = await request(app).get("/api/v1/app-release");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { android: "1.2.10", ios: null });
  assert.match(response.headers["cache-control"], /no-store/);
  delete process.env.ANDROID_PUBLISHED_VERSION;
  delete process.env.IOS_PUBLISHED_VERSION;
});
