import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareAnnouncementPhoto } from "../src/lib/announcementPhoto";

test("announcement photos are bounded, resized, and unsupported files are rejected", async () => {
  const previousImage = globalThis.Image;
  const previousDocument = globalThis.document;
  let maxWidth = 0;
  class MockImage {
    naturalWidth = 4000;
    naturalHeight = 3000;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  }
  Object.defineProperty(globalThis, "Image", { configurable: true, writable: true, value: MockImage });
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: {
    createElement: () => ({
      width: 0, height: 0,
      getContext() { maxWidth = Math.max(maxWidth, this.width); return { fillStyle: "", fillRect() {}, drawImage() {} }; },
      toBlob(callback: (value: Blob) => void, _type: string, quality: number) {
        callback(new Blob([new Uint8Array(quality > 0.68 ? 500 * 1024 : 350 * 1024)], { type: "image/jpeg" }));
      },
    }),
  } });
  try {
    const photo = new File([new Uint8Array(3 * 1024 * 1024)], "photo.png", { type: "image/png" });
    const prepared = await prepareAnnouncementPhoto(photo);
    assert.equal(prepared.type, "image/jpeg");
    assert.ok(prepared.size <= 400 * 1024);
    assert.equal(maxWidth, 1600);
    assert.ok(prepared.size * 6 < 3 * 1024 * 1024);
    await assert.rejects(() => prepareAnnouncementPhoto(new File(["bad"], "file.pdf", { type: "application/pdf" })), /JPEG, PNG or WebP/);
    await assert.rejects(() => prepareAnnouncementPhoto(new File([new Uint8Array(26 * 1024 * 1024)], "large.jpg", { type: "image/jpeg" })), /25 MB/);
  } finally {
    Object.defineProperty(globalThis, "Image", { configurable: true, writable: true, value: previousImage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: previousDocument });
  }
});
