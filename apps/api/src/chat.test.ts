import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server";
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.PHOTO_STORAGE = "mongodb";
const mediaDirectory = await mkdtemp(path.join(os.tmpdir(), "along-chat-"));
process.env.SOCIAL_MEDIA_DIR = mediaDirectory;
process.env.CHAT_MEDIA_DIR = mediaDirectory;
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.EMAIL_VERIFICATION_REQUIRED = "false";
const { createApp } = await import("./app.js");
const { User, ProfileSwipe, Match, Conversation, Message } =
  await import("./models.js");
const { eligibleProfile } = await import("./test-fixtures.js");
const { tokens } = await import("./auth.js");
const { chatEvents } = await import("./chat-events.js");
const app = createApp();
let db: MongoMemoryReplSet;
const ids: Record<string, string> = {},
  access: Record<string, string> = {};
before(
  async () => {
    db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(db.getUri());
    await ProfileSwipe.init();
    await Match.init();
    await Conversation.init();
    for (const key of ["asha", "ben", "cara", "dev", "esha"]) {
      const user = await User.create({
        name: key[0].toUpperCase() + key.slice(1),
        email: `${key}@example.test`,
        passwordHash: "fixture",
        birthDate: "1997-01-01",
      });
      ids[key] = String(user._id);
      access[key] = (await tokens(ids[key])).accessToken;
      await eligibleProfile(user._id);
    }
  },
  { timeout: 180000 },
);
after(async () => {
  await mongoose.disconnect();
  if (db) await db.stop();
  await rm(mediaDirectory, { recursive: true, force: true });
});
const as = (who: string) => ({ Authorization: `Bearer ${access[who]}` });
const like = (who: string, target: string) =>
  request(app)
    .post(`/api/v1/discovery/${ids[target]}/action`)
    .set(as(who))
    .send({ action: "like" });
const list = (who: string) =>
  request(app).get("/api/v1/conversations").set(as(who));
const send = (who: string, id: string, text: string) =>
  request(app)
    .post(`/api/v1/conversations/${id}/messages`)
    .set(as(who))
    .send({ text });
let conversationId = "";

test("a one-sided like opens no conversation", async () => {
  const r = await like("asha", "ben");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.mutual, false);
  assert.equal(r.body.data.conversationId, null);
  assert.deepEqual((await list("asha")).body.data, []);
  const likedBen = await request(app)
    .get("/api/v1/discovery/liked-me")
    .set(as("ben"));
  assert.equal(likedBen.status, 200, JSON.stringify(likedBen.body));
  assert.deepEqual(
    likedBen.body.data.map((p: { id: string }) => p.id),
    [ids.asha],
  );
  assert.ok(likedBen.body.data[0].likedAt);
  assert.equal(likedBen.body.data[0].email, undefined);
  assert.deepEqual(
    (await request(app).get("/api/v1/discovery/liked-me").set(as("asha"))).body
      .data,
    [],
  );
});

test("a mutual like creates one match and conversation, returned to the liker", async () => {
  const r = await like("ben", "asha");
  assert.equal(r.body.data.mutual, true);
  conversationId = r.body.data.conversationId;
  assert.ok(conversationId);
  assert.equal(
    (await like("ben", "asha")).body.data.conversationId,
    conversationId,
  );
  assert.equal(await Match.countDocuments(), 1);
  assert.deepEqual(
    (await request(app).get("/api/v1/discovery/liked-me").set(as("ben"))).body
      .data,
    [],
  );
  assert.equal(await Conversation.countDocuments(), 1);
  const profile = await request(app)
    .get(`/api/v1/discovery/${ids.ben}`)
    .set(as("asha"));
  assert.equal(profile.body.data.conversationId, conversationId);
  const rows = (await list("asha")).body.data;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, conversationId);
  assert.equal(rows[0].member.id, ids.ben);
  assert.ok(rows[0].member.photoId);
});

test("both members can message; unread counts clear when read", async () => {
  const sent = await send("asha", conversationId, "  Coffee on Thursday?  ");
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.data.text, "Coffee on Thursday?");
  assert.equal(sent.body.data.own, true);
  assert.equal((await send("asha", conversationId, "   ")).status, 400);
  assert.equal((await list("ben")).body.data[0].unread, 1);
  const receiptPath = `/api/v1/conversations/${conversationId}/delivered`;
  const pendingPath = `/api/v1/conversations/${conversationId}/pending-delivery`;
  assert.equal((await request(app).get(pendingPath).set(as("cara"))).status, 404);
  const pending = await request(app).get(pendingPath).set(as("ben"));
  assert.equal(pending.status, 200);
  assert.deepEqual(pending.body.data.map((m: { id: string }) => m.id), [sent.body.data.id]);
  assert.equal((await list("ben")).body.data[0].unread, 1);
  assert.equal((await request(app).post(receiptPath).set(as("cara")).send({ messageIds: [sent.body.data.id] })).status, 404);
  assert.equal((await request(app).post(receiptPath).set(as("asha")).send({ messageIds: [sent.body.data.id] })).status, 204);
  assert.equal((await Message.findById(sent.body.data.id))?.deliveredAt, undefined);
  assert.equal((await request(app).post(receiptPath).set(as("ben")).send({ messageIds: [sent.body.data.id] })).status, 204);
  assert.deepEqual((await request(app).get(pendingPath).set(as("ben"))).body.data, []);
  const delivered = await request(app).get(`/api/v1/conversations/${conversationId}`).set(as("asha"));
  assert.ok(delivered.body.data.messages[0].deliveredAt);
  assert.equal(delivered.body.data.messages[0].readAt, null);
  assert.equal((await request(app).post(receiptPath).set(as("ben")).send({ messageIds: [sent.body.data.id] })).status, 204);
  const readEvents: string[] = [];
  const onRead = (id: string) => readEvents.push(id);
  chatEvents.on("changed", onRead);
  const thread = await request(app)
    .get(`/api/v1/conversations/${conversationId}`)
    .set(as("ben"));
  chatEvents.off("changed", onRead);
  assert.equal(thread.status, 200);
  assert.deepEqual(readEvents, [conversationId]);
  const senderView = await request(app).get(`/api/v1/conversations/${conversationId}`).set(as("asha"));
  assert.ok(senderView.body.data.messages.find((m: { id: string }) => m.id === sent.body.data.id)?.readAt);
  assert.equal(thread.body.data.messages[0].own, false);
  assert.equal(thread.body.data.canSend, true);
  assert.equal((await list("ben")).body.data[0].unread, 0);
  const reply = await send("ben", conversationId, "Yes! 6 PM?");
  const newer = await request(app)
    .get(`/api/v1/conversations/${conversationId}?after=${sent.body.data.id}`)
    .set(as("asha"));
  assert.deepEqual(
    newer.body.data.messages.map((m: { id: string }) => m.id),
    [reply.body.data.id],
  );
});

test("replies reference messages in the same conversation and only the sender can delete", async () => {
  const original = await send("asha", conversationId, "Original private message");
  const id = original.body.data.id;
  const reply = await request(app).post(`/api/v1/conversations/${conversationId}/messages`).set(as("ben")).send({ text: "Reply", replyTo: id });
  assert.equal(reply.status, 201);
  assert.equal(reply.body.data.replyToId, id);
  assert.equal((await request(app).post(`/api/v1/conversations/${conversationId}/messages`).set(as("ben")).send({ text: "Invalid", replyTo: new mongoose.Types.ObjectId().toString() })).status, 400);
  assert.equal((await request(app).delete(`/api/v1/conversations/${conversationId}/messages/${id}`).set(as("ben"))).status, 404);
  assert.equal((await request(app).delete(`/api/v1/conversations/${conversationId}/messages/${id}`).set(as("cara"))).status, 404);
  const deleted = await request(app).delete(`/api/v1/conversations/${conversationId}/messages/${id}`).set(as("asha"));
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data.deleted, true);
  const stored = await Message.findById(id).lean();
  assert.equal(stored?.text, "");
  const thread = await request(app).get(`/api/v1/conversations/${conversationId}`).set(as("ben"));
  assert.equal(thread.body.data.messages.find((m: { id: string }) => m.id === id).text, "This message was deleted");
});

test("APK inbox and message identifiers work with retries", async () => {
  const inbox = await request(app).get("/api/v1/conversations/inbox?limit=1").set(as("asha"));
  assert.equal(inbox.status, 200, JSON.stringify(inbox.body));
  assert.equal(inbox.body.data.items[0].id, conversationId);
  assert.equal(typeof inbox.body.data.totalUnread, "number");
  const payload = { text: "APK compatibility", clientId: "apk-retry-1234" };
  const first = await request(app).post(`/api/v1/conversations/${conversationId}/messages`).set(as("asha")).send(payload);
  const second = await request(app).post(`/api/v1/conversations/${conversationId}/messages`).set(as("asha")).send(payload);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.equal(first.body.data.id, second.body.data.id);
});

test("members can send photos and documents that only the pair can open", async () => {
  const png = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#F47768" },
  })
    .png()
    .toBuffer();
  const photo = await request(app)
    .post(`/api/v1/conversations/${conversationId}/attachments`)
    .set(as("asha"))
    .field("text", "Our café")
    .attach("file", png, { filename: "cafe.png", contentType: "image/png" });
  assert.equal(photo.status, 201, JSON.stringify(photo.body));
  assert.equal(photo.body.data.text, "Our café");
  assert.equal(photo.body.data.attachment.kind, "image");
  assert.equal(photo.body.data.attachment.name, "cafe.jpg");
  assert.equal(photo.body.data.attachment.mimeType, "image/jpeg");
  assert.ok(photo.body.data.attachment.size < 100_000);
  assert.equal(photo.body.data.attachment.asset, undefined);
  const image = await request(app)
    .get(`/api/v1${photo.body.data.attachment.path}`)
    .set(as("ben"));
  assert.equal(image.status, 200);
  assert.ok(image.body.length < 100_000);
  assert.match(String(image.headers["content-type"]), /^image\/jpeg/);
  assert.equal((await sharp(image.body).metadata()).width, 40);
  assert.equal(
    (
      await request(app)
        .get(`/api/v1${photo.body.data.attachment.path}`)
        .set(as("cara"))
    ).status,
    404,
  );

  const pdf = Buffer.from("%PDF-1.4\n% Along test\n%%EOF\n");
  const doc = await request(app)
    .post(`/api/v1/conversations/${conversationId}/attachments`)
    .set(as("ben"))
    .attach("file", pdf, {
      filename: "../../Itinerary.pdf",
      contentType: "application/pdf",
    });
  assert.equal(doc.status, 201, JSON.stringify(doc.body));
  assert.equal(doc.body.data.text, "");
  assert.equal(doc.body.data.attachment.kind, "file");
  assert.equal(doc.body.data.attachment.name, "Itinerary.pdf");
  const link = await request(app)
    .post(
      `/api/v1/conversations/${conversationId}/messages/${doc.body.data.id}/attachment-link`,
    )
    .set(as("asha"));
  assert.equal(link.status, 200);
  const download = await request(app).get(`/api/v1${link.body.data.path}`);
  assert.equal(download.status, 200);
  assert.match(
    String(download.headers["content-disposition"]),
    /^attachment; filename="?Itinerary.pdf"?$/,
  );
  assert.equal(Buffer.compare(download.body, pdf), 0);
  assert.equal(
    (await request(app).get("/api/v1/conversations/attachments/forged")).status,
    404,
  );
  assert.equal(
    (
      await request(app)
        .post(
          `/api/v1/conversations/${conversationId}/messages/${doc.body.data.id}/attachment-link`,
        )
        .set(as("cara"))
    ).status,
    404,
  );

  const thread = await request(app)
    .get(`/api/v1/conversations/${conversationId}`)
    .set(as("asha"));
  const last = thread.body.data.messages.at(-1);
  assert.equal(last.attachment.kind, "file");
  assert.equal(last.attachment.asset, undefined);
  assert.equal((await request(app).delete(`/api/v1/conversations/${conversationId}/messages/${doc.body.data.id}`).set(as("ben"))).status, 200);
  assert.equal((await request(app).get(`/api/v1${link.body.data.path}`)).status, 404);
  assert.equal((await request(app).get(`/api/v1${doc.body.data.attachment.path}`).set(as("asha"))).status, 404);

  // Executables, scripts and renamed files are refused.
  for (const [filename, contentType] of [
    ["setup.exe", "application/x-msdownload"],
    ["page.html", "text/html"],
    ["report.exe", "application/pdf"],
  ])
    assert.equal(
      (
        await request(app)
          .post(`/api/v1/conversations/${conversationId}/attachments`)
          .set(as("asha"))
          .attach("file", Buffer.from("x"), { filename, contentType })
      ).status,
      400,
      filename,
    );
  assert.equal(
    (
      await request(app)
        .post(`/api/v1/conversations/${conversationId}/attachments`)
        .set(as("asha"))
        .attach("file", Buffer.from("not an image"), {
          filename: "fake.png",
          contentType: "image/png",
        })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/v1/conversations/${conversationId}/attachments`)
        .set(as("cara"))
        .attach("file", png, { filename: "x.png", contentType: "image/png" })
    ).status,
    404,
  );
});

test("F02 attachment retries use the same message and reject changed bytes", async () => {
  const send = (bytes: string) =>
    request(app)
      .post(`/api/v1/conversations/${conversationId}/attachments`)
      .set(as("ben"))
      .field("clientId", "attachment-retry-001")
      .field("text", "Trip notes")
      .attach("file", Buffer.from(bytes), {
        filename: "notes.csv",
        contentType: "text/csv",
      });
  const responses = await Promise.all([
    send("Place,Day\nAirport,Monday\n"),
    send("Place,Day\nAirport,Monday\n"),
  ]);
  assert.deepEqual(
    responses.map((r) => r.status),
    [201, 201],
    JSON.stringify(responses.map((r) => r.body)),
  );
  assert.equal(responses[0]!.body.data.id, responses[1]!.body.data.id);
  assert.equal(
    await Message.countDocuments({
      conversation: conversationId,
      clientId: "attachment-retry-001",
    }),
    1,
  );
  assert.equal((await send("Changed bytes\n")).status, 409);
});

test("outsiders cannot read or post in a conversation", async () => {
  assert.equal(
    (
      await request(app)
        .get(`/api/v1/conversations/${conversationId}`)
        .set(as("cara"))
    ).status,
    404,
  );
  assert.equal((await send("cara", conversationId, "hi")).status, 404);
});

test("messaging restrictions block sending but not reading", async () => {
  await User.updateOne({ _id: ids.asha }, { "restrictions.messaging": true });
  assert.equal((await send("asha", conversationId, "hello")).status, 403);
  const thread = await request(app)
    .get(`/api/v1/conversations/${conversationId}`)
    .set(as("asha"));
  assert.equal(thread.status, 200);
  assert.equal(thread.body.data.canSend, false);
  await User.updateOne({ _id: ids.asha }, { "restrictions.messaging": false });
});

test("blocking ends the match and hides the conversation for both", async () => {
  await like("cara", "dev");
  const id = (await like("dev", "cara")).body.data.conversationId;
  assert.ok(id);
  const blocked = await request(app)
    .post("/api/v1/blocks")
    .set(as("cara"))
    .send({ userId: ids.dev });
  assert.equal(blocked.status, 204);
  assert.equal((await send("dev", id, "hello?")).status, 404);
  assert.deepEqual((await list("dev")).body.data, []);
  assert.deepEqual((await list("cara")).body.data, []);
});

test("unmatching is final, even if both like again", async () => {
  assert.equal(
    (
      await request(app)
        .post(`/api/v1/conversations/${conversationId}/unmatch`)
        .set(as("ben"))
    ).status,
    204,
  );
  assert.deepEqual((await list("asha")).body.data, []);
  assert.equal((await send("asha", conversationId, "hi")).status, 404);
  assert.equal((await like("asha", "ben")).body.data.conversationId, null);
});

test("mutual likes from before chat existed are backfilled into conversations", async () => {
  await ProfileSwipe.create([
    { user: ids.esha, target: ids.cara, action: "like" },
    { user: ids.cara, target: ids.esha, action: "like" },
  ]);
  const rows = (await list("esha")).body.data;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].member.id, ids.cara);
});

test("passing on someone who liked you removes them from liked-you", async () => {
  await ProfileSwipe.create({
    user: ids.dev,
    target: ids.esha,
    action: "like",
  });
  const before = await request(app)
    .get("/api/v1/discovery/liked-me")
    .set(as("esha"));
  assert.ok(before.body.data.some((p: { id: string }) => p.id === ids.dev));
  await request(app)
    .post(`/api/v1/discovery/${ids.dev}/action`)
    .set(as("esha"))
    .send({ action: "pass" });
  const after = await request(app)
    .get("/api/v1/discovery/liked-me")
    .set(as("esha"));
  assert.ok(!after.body.data.some((p: { id: string }) => p.id === ids.dev));
});
