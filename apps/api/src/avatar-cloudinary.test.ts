import { test, after } from "node:test";
import assert from "node:assert/strict";
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "123456";
process.env.CLOUDINARY_API_SECRET = "test-secret";
const { readCloudinaryPhoto } = await import("./photos.js");
const originalFetch = globalThis.fetch;
after(() => { globalThis.fetch = originalFetch; });
test("avatar requests a bounded authenticated Cloudinary image and falls back when unavailable", async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input); calls.push(url);
    if (calls.length === 1) return new Response(null, { status: 403 });
    return new Response("original", { status: 200 });
  }) as typeof fetch;
  const result = await readCloudinaryPhoto("along/profiles/example/image", { thumbnail: true });
  assert.equal(result.toString(), "original");
  assert.equal(calls.length, 2);
  assert.match(calls[0], /authenticated/);
  assert.match(calls[0], /w_160/);
  assert.match(calls[0], /h_160/);
  assert.doesNotMatch(calls[1], /w_160/);
});
