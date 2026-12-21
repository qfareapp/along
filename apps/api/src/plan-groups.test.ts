import { before, beforeEach, after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import os from "node:os";
import nodePath from "node:path";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import sharp from "sharp";
import { MongoMemoryReplSet } from "mongodb-memory-server";
process.env.NODE_ENV = "test";
process.env.ADMIN_AUTH_MODE = "mfa";
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.EMAIL_VERIFICATION_REQUIRED = "false";
process.env.TRUST_PROXY_HOPS = "1";
process.env.PHOTO_STORAGE = "mongodb";
const mediaDirectory = await mkdtemp(nodePath.join(os.tmpdir(), "along-group-"));
process.env.SOCIAL_MEDIA_DIR = mediaDirectory;
process.env.CHAT_MEDIA_DIR = mediaDirectory;
const { createApp } = await import("./app.js");
const {
  Activity,
  ActivityInterest,
  Block,
  Category,
  Match,
  Conversation,
  Profile,
  User,
  Report,
} = await import("./models.js");
const { PlanGroup, PlanGroupMember, PlanGroupMessage } =
  await import("./plan-group-models.js");
const { acceptActivityInterest } = await import("./activities.js");
const { eligibleProfile } = await import("./test-fixtures.js");
const { tokens } = await import("./auth.js");
let app = createApp();
let db: MongoMemoryReplSet,
  plan: string,
  sequence = 0;
const ids: string[] = [],
  access: string[] = [];
const get = (path: string, who = 0) =>
  request(app)
    .get(`/api/v1/plan-groups${path}`)
    .set("X-Forwarded-For", `198.51.100.${sequence}`)
    .auth(access[who], { type: "bearer" });
const post = (path: string, body: unknown = {}, who = 0) =>
  request(app)
    .post(`/api/v1/plan-groups${path}`)
    .set("X-Forwarded-For", `198.51.100.${sequence}`)
    .auth(access[who], { type: "bearer" })
    .send(body);
const mode = (id: string, value: "everyone" | "organiser_only", who = 0) =>
  request(app)
    .patch(`/api/v1/plan-groups/${id}/settings`)
    .set("X-Forwarded-For", `198.51.100.${sequence}`)
    .auth(access[who], { type: "bearer" })
    .send({ messagingMode: value });
const send = (
  id: string,
  who = 1,
  clientId = crypto.randomUUID(),
  text = "Looking forward to our trip!",
) => post(`/${id}/messages`, { text, clientId }, who);
const removeMember = (id: string, target: string, who = 0) =>
  request(app)
    .delete(`/api/v1/plan-groups/${id}/members/${target}`)
    .set("X-Forwarded-For", `198.51.100.${sequence}`)
    .auth(access[who], { type: "bearer" });
async function selected(count = 2) {
  const participants = ids.slice(1, count + 1);
  await Activity.updateOne({ _id: plan }, { participants });
  await ActivityInterest.updateMany(
    { activity: plan, user: { $in: participants } },
    { status: "accepted" },
  );
}
async function group(value: "everyone" | "organiser_only" = "everyone") {
  const response = await post("", { activityId: plan, messagingMode: value });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.data.id as string;
}
before(
  async () => {
    db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(db.getUri());
    await Promise.all([
      Activity.init(),
      ActivityInterest.init(),
      PlanGroup.init(),
      PlanGroupMember.init(),
      PlanGroupMessage.init(),
      Match.init(),
      Conversation.init(),
    ]);
    await Category.create({ slug: "travel", name: "Travel" });
    for (let i = 0; i < 22; i++) {
      const user = await User.create({
        name: i ? `Traveller ${i}` : "Trip organiser",
        email: `group-${i}@example.test`,
        birthDate: "1997-01-01",
        identityVerified: true,
        passwordHash: "fixture",
      });
      ids.push(String(user._id));
      access.push((await tokens(String(user._id))).accessToken);
      await eligibleProfile(user._id);
    }
    await Profile.updateMany(
      {},
      { approximateLocation: { type: "Point", coordinates: [88.36, 22.57] } },
    );
  },
  { timeout: 180000 },
);
beforeEach(async () => {
  // Isolate per-app rate-limit stores between independent cases.
  app = createApp();
  sequence++;
  await Promise.all([
    PlanGroup.deleteMany({}),
    PlanGroupMember.deleteMany({}),
    PlanGroupMessage.deleteMany({}),
    Activity.deleteMany({}),
    ActivityInterest.deleteMany({}),
    Block.deleteMany({}),
    Match.deleteMany({}),
    Conversation.deleteMany({}),
    Report.deleteMany({}),
  ]);
  await User.updateMany(
    {},
    { status: "active", restrictions: {}, sessionVersion: 0 },
  );
  plan = String(
    (
      await Activity.create({
        creator: ids[0],
        category: "travel",
        type: "together",
        activityType: "group",
        capacity: 10,
        title: "Weekend mountain trip",
        description: "A group trip with selected attendees.",
        zone: "Park Street",
        startsAt: new Date(Date.now() + 7 * 86400000),
      })
    )._id,
  );
  await ActivityInterest.create(
    ids
      .slice(1, 21)
      .map((user) => ({ user, activity: plan, status: "pending" })),
  );
});
after(async () => {
  await mongoose.disconnect();
  if (db) await db.stop();
  await rm(mediaDirectory, { recursive: true, force: true });
});

test("10 accepted out of 20 applicants create exactly 11 group members including the organiser", async () => {
  const applicants = await ActivityInterest.find({ activity: plan }).sort({
    _id: 1,
  });
  for (const interest of applicants.slice(0, 10))
    await acceptActivityInterest(ids[0], String(interest._id));
  const id = await group();
  const response = await get(`/${id}`);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.data.memberCount, 11);
  assert.equal(
    response.body.data.members.filter(
      (m: { isOrganiser: boolean }) => m.isOrganiser,
    ).length,
    1,
  );
  assert.equal(await PlanGroupMember.countDocuments({ group: id }), 11);
  assert.equal(
    await ActivityInterest.countDocuments({
      activity: plan,
      status: "pending",
    }),
    10,
  );
  assert.equal((await get(`/${id}`, 11)).status, 404);
  await assert.rejects(
    acceptActivityInterest(ids[0], String(applicants[10]!._id)),
    /Activity Full/,
  );
});
test("only the organiser creates a group and only for a group plan with accepted attendees", async () => {
  assert.equal((await post("", { activityId: plan })).status, 409);
  await selected();
  assert.equal((await post("", { activityId: plan }, 1)).status, 404);
  assert.equal((await post("", { activityId: plan }, 3)).status, 404);
  await Activity.updateOne({ _id: plan }, { activityType: "one_on_one" });
  assert.equal((await post("", { activityId: plan })).status, 404);
});
test("concurrent create requests are idempotent and cannot reset the chosen messaging mode", async () => {
  await selected();
  const responses = await Promise.all([
    post("", { activityId: plan, messagingMode: "organiser_only" }),
    post("", { activityId: plan, messagingMode: "organiser_only" }),
  ]);
  assert(
    responses.every((r) => [200, 201].includes(r.status)),
    JSON.stringify(responses.map((r) => r.body)),
  );
  assert.equal(responses[0].body.data.id, responses[1].body.data.id);
  assert.equal(await PlanGroup.countDocuments(), 1);
  assert.equal(await PlanGroupMessage.countDocuments({ kind: "created" }), 1);
  await post("", { activityId: plan, messagingMode: "everyone" });
  assert.equal((await PlanGroup.findOne())!.messagingMode, "organiser_only");
});
test("pending, declined, and nonapplicant users cannot discover, read, post, or mark a group read", async () => {
  await selected();
  const id = await group();
  await ActivityInterest.updateOne(
    { activity: plan, user: ids[4] },
    { status: "declined" },
  );
  for (const who of [3, 4, 21]) {
    assert.deepEqual((await get("", who)).body.data, []);
    assert.equal((await get(`/for-plan/${plan}`, who)).status, 404);
    assert.equal((await get(`/${id}`, who)).status, 404);
    assert.equal((await send(id, who)).status, 404);
    assert.equal(
      (await post(`/${id}/read`, { throughSequence: 1 }, who)).status,
      404,
    );
  }
});
test("everyone mode supports conversation with participant names and organiser identity", async () => {
  await selected();
  const id = await group();
  assert.equal((await send(id, 1)).status, 201);
  assert.equal((await send(id, 2)).status, 201);
  const thread = (await get(`/${id}`)).body.data;
  assert.equal(
    thread.messages.filter((m: { kind: string }) => m.kind === "message")
      .length,
    2,
  );
  assert.equal(thread.messages.at(-1).sender.name, "Traveller 2");
  assert.equal(thread.messages.at(-1).sender.isOrganiser, false);
  assert.equal(thread.members[0].email, undefined);
  assert.equal(thread.members[0].restrictions, undefined);
});
test("only the organiser can change permissions; attendees remain able to read announcements", async () => {
  await selected();
  const id = await group();
  assert.equal((await mode(id, "organiser_only", 1)).status, 403);
  assert.equal((await mode(id, "organiser_only")).status, 200);
  assert.equal((await send(id, 1)).status, 403);
  assert.equal((await get(`/${id}`, 1)).body.data.canSend, false);
  assert.equal((await send(id, 0)).status, 201);
  assert.equal(
    (await get(`/${id}`, 1)).body.data.messages.at(-1).sender.isOrganiser,
    true,
  );
  assert.equal((await mode(id, "everyone")).status, 200);
  assert.equal((await send(id, 1)).status, 201);
});
test("organiser removal revokes every chat entry point, updates the roster, and preserves plan attendance", async () => {
  await selected();
  const id = await group();
  await send(id, 1);
  assert.equal((await removeMember(id, ids[1]!)).status, 204);
  const thread = (await get(`/${id}`)).body.data;
  assert.equal(thread.memberCount, 2);
  assert(
    !thread.members.some((member: { id: string }) => member.id === ids[1]),
  );
  assert.equal(thread.messages.at(-1).kind, "removed");
  assert.match(thread.messages.at(-1).text, /Traveller 1 was removed/);
  assert.deepEqual((await get("", 1)).body.data, []);
  assert.equal((await get(`/for-plan/${plan}`, 1)).status, 404);
  assert.equal((await get(`/${id}`, 1)).status, 404);
  assert.equal((await get(`/${id}?before=2`, 1)).status, 404);
  assert.equal((await send(id, 1)).status, 404);
  assert.equal(
    (await post(`/${id}/read`, { throughSequence: 999 }, 1)).status,
    404,
  );
  assert.equal((await mode(id, "organiser_only", 1)).status, 404);
  assert.equal((await send(id, 2)).status, 201);
  assert(
    (await Activity.findById(plan))!.participants.some(
      (user) => String(user) === ids[1],
    ),
  );
  const interest = await ActivityInterest.findOne({
    activity: plan,
    user: ids[1],
  });
  assert.equal(interest!.status, "accepted");
  await acceptActivityInterest(ids[0], String(interest!._id));
  await post("", { activityId: plan });
  assert.equal((await get(`/${id}`, 1)).status, 404);
});

test("only the organiser removes members and the organiser cannot be removed", async () => {
  await selected();
  const id = await group("organiser_only");
  assert.equal((await removeMember(id, ids[2]!, 1)).status, 403);
  assert.equal((await removeMember(id, ids[0]!, 1)).status, 403);
  assert.equal((await removeMember(id, ids[0]!)).status, 400);
  assert.equal((await removeMember(id, ids[1]!, 3)).status, 404);
  assert.equal((await removeMember(id, ids[3]!)).status, 404);
  assert.equal((await removeMember(id, "invalid")).status, 404);
  assert.equal((await get(`/${id}`)).body.data.memberCount, 3);
  assert.equal((await removeMember(id, ids[1]!)).status, 204);
  assert.equal((await removeMember(id, ids[2]!)).status, 204);
  assert.equal((await get(`/${id}`)).body.data.memberCount, 1);
  assert.equal((await send(id, 0)).status, 201);
});

test("concurrent removal retries produce one notice", async () => {
  await selected();
  const id = await group();
  const replies = await Promise.all([
    removeMember(id, ids[1]!),
    removeMember(id, ids[1]!),
  ]);
  assert(
    replies.every((reply) => reply.status === 204),
    JSON.stringify(replies.map((reply) => reply.body)),
  );
  assert.equal(
    await PlanGroupMessage.countDocuments({ group: id, kind: "removed" }),
    1,
  );
  assert.equal((await get(`/${id}`)).body.data.memberCount, 2);
});

test("removal racing a send prevents messages after the removal notice", async () => {
  await selected();
  const id = await group();
  const key = crypto.randomUUID();
  const [removed, sent] = await Promise.all([
    removeMember(id, ids[1]!),
    send(id, 1, key),
  ]);
  assert.equal(removed.status, 204, JSON.stringify(removed.body));
  assert([201, 404].includes(sent.status), JSON.stringify(sent.body));
  const notice = await PlanGroupMessage.findOne({ group: id, kind: "removed" });
  const message = await PlanGroupMessage.findOne({ group: id, clientId: key });
  if (message) assert(message.sequence < notice!.sequence);
  assert.equal((await send(id, 1)).status, 404);
});

test("a mode change racing a participant send has a consistent transactional ordering", async () => {
  await selected();
  const id = await group();
  const [changed, message] = await Promise.all([
    mode(id, "organiser_only"),
    send(id, 1),
  ]);
  assert.equal(changed.status, 200);
  assert([201, 403].includes(message.status), JSON.stringify(message.body));
  const permission = await PlanGroupMessage.findOne({
    group: id,
    kind: "permissions",
  });
  if (message.status === 201)
    assert(message.body.data.sequence < permission!.sequence);
  assert.equal((await send(id, 2)).status, 403);
});
test("retrying a message concurrently persists one message and rejects altered retry text", async () => {
  await selected();
  const id = await group();
  const key = crypto.randomUUID();
  const replies = await Promise.all([send(id, 1, key), send(id, 1, key)]);
  assert(
    replies.every((r) => r.status === 201),
    JSON.stringify(replies.map((r) => r.body)),
  );
  assert.equal(replies[0].body.data.id, replies[1].body.data.id);
  assert.equal(await PlanGroupMessage.countDocuments({ clientId: key }), 1);
  const ownThread = await get(`/${id}`, 1);
  const ownerThread = await get(`/${id}`, 0);
  assert.equal(ownThread.body.data.messages.find((message: {id:string}) => message.id === replies[0].body.data.id).clientId, key);
  assert.equal(ownerThread.body.data.messages.find((message: {id:string}) => message.id === replies[0].body.data.id).clientId, null);
  assert.equal((await PlanGroup.findById(id))!.lastSequence, 2);
  assert.equal((await send(id, 1, key, "Different message")).status, 409);
});
test("newly accepted attendees join automatically without access to earlier messages", async () => {
  await selected(1);
  const id = await group();
  await send(id, 0, crypto.randomUUID(), "Earlier conversation");
  const interest = await ActivityInterest.findOne({
    activity: plan,
    user: ids[2],
  });
  await acceptActivityInterest(ids[0], String(interest!._id));
  const thread = (await get(`/${id}`, 2)).body.data;
  assert.equal(thread.memberCount, 3);
  assert(thread.messages.some((m: { kind: string }) => m.kind === "joined"));
  assert(
    !thread.messages.some(
      (m: { text: string }) => m.text === "Earlier conversation",
    ),
  );
  await acceptActivityInterest(ids[0], String(interest!._id));
  assert.equal(
    await PlanGroupMessage.countDocuments({ group: id, kind: "joined" }),
    1,
  );
  assert.equal((await send(id, 2)).status, 201);
});
test("group creation racing an acceptance still includes the newly selected user exactly once", async () => {
  await selected(1);
  const interest = await ActivityInterest.findOne({
    activity: plan,
    user: ids[2],
  });
  const [created] = await Promise.all([
    post("", { activityId: plan }),
    acceptActivityInterest(ids[0], String(interest!._id)),
  ]);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(
    await PlanGroupMember.countDocuments({
      group: created.body.data.id,
      user: ids[2],
    }),
    1,
  );
  assert.equal((await get(`/${created.body.data.id}`, 2)).status, 200);
});
test("read receipts broadcast only when the read position advances", async () => {
  await selected();
  const id = await group();
  await send(id, 1);
  const { communityEvents } = await import("./community-service.js");
  let changes = 0;
  const onChanged = (groupId: string) => { if (groupId === id) changes++; };
  communityEvents.on("group-changed", onChanged);
  try {
    assert.equal((await post(`/${id}/read`, { throughSequence: 2 }, 2)).status, 204);
    assert.equal(changes, 1);
    assert.equal((await post(`/${id}/read`, { throughSequence: 2 }, 2)).status, 204);
    assert.equal(changes, 1);
  } finally {
    communityEvents.off("group-changed", onChanged);
  }
});

test("unread counts and read positions are per member and cannot skip future messages", async () => {
  await selected();
  const id = await group();
  for (const who of [0, 1, 2])
    await post(`/${id}/read`, { throughSequence: 999999 }, who);
  await send(id, 1);
  const beforeReceipt = (await get(`/${id}`, 1)).body.data.messages.find((m: { sequence: number }) => m.sequence === 2);
  assert.equal(beforeReceipt.readByCount, 0);
  assert.equal((await get("", 0)).body.data[0].unread, 1);
  assert.equal((await get("", 1)).body.data[0].unread, 0);
  assert.equal((await get("", 2)).body.data[0].unread, 1);
  await post(`/${id}/read`, { throughSequence: 2 }, 2);
  const afterReceipt = (await get(`/${id}`, 1)).body.data.messages.find((m: { sequence: number }) => m.sequence === 2);
  assert.equal(afterReceipt.readByCount, 1);
  const recipientView = (await get(`/${id}`, 2)).body.data.messages.find((m: { sequence: number }) => m.sequence === 2);
  assert.equal(recipientView.readByCount, undefined);
  assert.equal((await get("", 2)).body.data[0].unread, 0);
  assert.equal((await get("", 0)).body.data[0].unread, 1);
  await send(id, 1);
  assert.equal((await get("", 2)).body.data[0].unread, 1);
});
test("history is paginated in order and never crosses into another group", async () => {
  await selected();
  const id = await group();
  for (let i = 0; i < 5; i++)
    await send(id, 0, crypto.randomUUID(), `Message ${i}`);
  const latest = (await get(`/${id}?limit=2`)).body.data;
  assert.deepEqual(
    latest.messages.map((m: { sequence: number }) => m.sequence),
    [5, 6],
  );
  const earlier = (await get(`/${id}?limit=2&before=${latest.nextBefore}`)).body
    .data;
  assert.deepEqual(
    earlier.messages.map((m: { sequence: number }) => m.sequence),
    [3, 4],
  );
  assert.equal((await get(`/${id}?limit=101`)).status, 400);
  assert.equal(
    (await get(`/${crypto.randomBytes(12).toString("hex")}`)).status,
    404,
  );
});
test("revoked selection, organiser blocks, suspensions and moderation removal revoke access", async () => {
  await selected();
  const id = await group();
  await Activity.updateOne({ _id: plan }, { $pull: { participants: ids[1] } });
  assert.equal((await get(`/${id}`, 1)).status, 404);
  await Block.create({ user: ids[0], target: ids[2] });
  assert.equal((await send(id, 2)).status, 404);
  assert.deepEqual((await get("", 2)).body.data, []);
  await Block.deleteMany({});
  await User.updateOne({ _id: ids[0] }, { status: "suspended" });
  assert.equal((await get(`/${id}`, 2)).status, 404);
  await User.updateOne({ _id: ids[0] }, { status: "active" });
  await Activity.updateOne({ _id: plan }, { status: "paused" });
  assert.equal((await get(`/${id}`, 2)).status, 404);
  await Activity.updateOne({ _id: plan }, { status: "deleted" });
  assert.equal((await get(`/${id}`)).status, 404);
});
test("completed or past-date plans retain selected-member coordination; messaging restrictions still apply", async () => {
  await selected();
  const id = await group();
  await Activity.updateOne(
    { _id: plan },
    { startsAt: new Date(Date.now() - 86400000), ownerState: "successful" },
  );
  assert.equal((await get(`/${id}`, 1)).status, 200);
  await User.updateOne({ _id: ids[1] }, { "restrictions.messaging": true });
  assert.equal((await get(`/${id}`, 1)).body.data.canSend, false);
  assert.equal((await send(id, 1)).status, 403);
});
test("members cannot add outsiders, spoof senders, elevate themselves, or submit invalid messages", async () => {
  await selected();
  const id = await group();
  assert.equal(
    (
      await post(
        `/${id}/messages`,
        { text: "hi", clientId: "valid-key", sender: ids[0] },
        1,
      )
    ).status,
    400,
  );
  assert.equal(
    (await post(`/${id}/messages`, { text: " ", clientId: "valid-key" }, 1))
      .status,
    400,
  );
  assert.equal(
    (
      await post(
        `/${id}/messages`,
        { text: "x".repeat(2001), clientId: "valid-key" },
        1,
      )
    ).status,
    400,
  );
  assert.equal(
    (await post("", { activityId: plan, members: [ids[21]] })).status,
    400,
  );
  assert.equal((await get("/invalid")).status, 404);
});

test("participant blocks hide messages, previews, unread counts and roster entries in both directions", async () => {
  await selected();
  const id = await group();
  await send(id, 1, crypto.randomUUID(), "Hidden message from blocked participant");
  const previousKey = (await get(`/${id}`, 2)).body.data.visibilityKey;
  await Block.create({ user: ids[2], target: ids[1] });
  const thread = (await get(`/${id}`, 2)).body.data;
  assert.notEqual(thread.visibilityKey, previousKey);
  assert.ok(!thread.members.some((m: { id: string }) => m.id === ids[1]));
  assert.ok(!thread.messages.some((m: { sender: { id: string } }) => m.sender.id === ids[1]));
  assert.equal(thread.unread, 1); // Only the organiser's group-created announcement.
  assert.notEqual(thread.lastMessage.sender.id, ids[1]);
  await send(id, 2, crypto.randomUUID(), "A reply hidden from the blocked participant");
  assert.ok(!(await get(`/${id}`, 1)).body.data.messages.some((m: { sender: { id: string } }) => m.sender.id === ids[2]));
});

test("group message reports require membership and the reporter's permitted history", async () => {
  await selected();
  const id = await group();
  const msg = (await send(id, 1, crypto.randomUUID(), "Selected message for moderation")).body.data;
  const report = (who: number, body = {}) => request(app).post("/api/v1/reports").auth(access[who], { type: "bearer" }).send({ groupId: id, groupMessageId: msg.id, userId: ids[1], category: "harassment", reason: "Please review this selected group message", ...body });
  const valid = await report(2);
  assert.equal(valid.status, 201);
  assert.equal((await Report.findById(valid.body.data.reference).select("+evidenceText"))!.evidenceText, "Selected message for moderation");
  assert.equal((await report(21)).status, 404);
  assert.equal((await report(2, { userId: ids[0] })).status, 404);
  await PlanGroupMember.updateOne({ group: id, user: ids[2] }, { joinedAfter: msg.sequence });
  assert.equal((await report(2)).status, 404);
});

const upload = (
  id: string,
  who: number,
  file: { bytes: Buffer; name: string; type: string },
  clientId: string = crypto.randomUUID(),
  text = "",
) =>
  request(app)
    .post(`/api/v1/plan-groups/${id}/attachments`)
    .set("X-Forwarded-For", `198.51.100.${sequence}`)
    .auth(access[who], { type: "bearer" })
    .field("clientId", clientId)
    .field("text", text)
    .attach("file", file.bytes, {
      filename: file.name,
      contentType: file.type,
    });
const notes = {
  bytes: Buffer.from("Meet at gate 4."),
  name: "notes.txt",
  type: "text/plain",
};
const storedFiles = async () =>
  (await readdir(mediaDirectory)).filter((name) => name.endsWith(".bin"));
const download = (path: string, who?: number) => {
  const call = request(app)
    .get(`/api/v1${path}`)
    .set("X-Forwarded-For", `198.51.100.${sequence}`);
  return who === undefined ? call : call.auth(access[who], { type: "bearer" });
};

test("members share photos and files privately in a plan group", async () => {
  await selected();
  const id = await group();
  const photo = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#ff6852" },
  })
    .png()
    .toBuffer();
  const image = await upload(
    id,
    1,
    { bytes: photo, name: "view.png", type: "image/png" },
    crypto.randomUUID(),
    "The view",
  );
  assert.equal(image.status, 201, JSON.stringify(image.body));
  assert.equal(image.body.data.text, "The view");
  assert.equal(image.body.data.attachment.kind, "image");
  assert.equal(image.body.data.attachment.mimeType, "image/jpeg");
  assert.equal(image.body.data.attachment.asset, undefined);
  const shown = await download(image.body.data.attachment.path, 2);
  assert.equal(shown.status, 200);
  assert.match(shown.headers["content-type"], /^image\/jpeg/);

  const file = await upload(id, 1, notes);
  assert.equal(file.status, 201, JSON.stringify(file.body));
  assert.equal(file.body.data.text, "");
  const thread = await get(`/${id}`, 2);
  const row = thread.body.data.messages.at(-1);
  assert.equal(row.attachment.name, "notes.txt");
  assert.equal(thread.body.data.lastMessage.attachment.kind, "file");
  assert.doesNotMatch(JSON.stringify(thread.body), /local-file|requestHash/);

  const link = await post(`/${id}/messages/${row.id}/attachment-link`, {}, 2);
  assert.equal(link.status, 200, JSON.stringify(link.body));
  const opened = await download(link.body.data.path);
  assert.equal(opened.status, 200);
  assert.equal(opened.text, "Meet at gate 4.");

  // Outsiders cannot upload, view or mint links.
  assert.equal((await upload(id, 5, notes)).status, 404);
  assert.equal(
    (await download(row.attachment.path, 5)).status,
    404,
  );
  // A removed member loses access, including links issued earlier.
  assert.equal((await removeMember(id, ids[2]!)).status, 204);
  assert.equal((await download(row.attachment.path, 2)).status, 404);
  assert.equal((await download(link.body.data.path)).status, 404);
});

test("group uploads follow send permissions, file rules and retries", async () => {
  await selected();
  const id = await group("organiser_only");
  const before = (await storedFiles()).length;
  assert.equal((await upload(id, 1, notes)).status, 403);
  const program = {
    bytes: Buffer.from("MZ"),
    name: "setup.exe",
    type: "application/octet-stream",
  };
  assert.equal((await upload(id, 0, program)).status, 400);
  assert.equal((await storedFiles()).length, before);

  const clientId = crypto.randomUUID();
  const [first, second] = await Promise.all([
    upload(id, 0, notes, clientId),
    upload(id, 0, notes, clientId),
  ]);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.equal(first.body.data.id, second.body.data.id);
  assert.equal((await storedFiles()).length, before + 1);
  assert.equal(await PlanGroupMessage.countDocuments({ clientId }), 1);
  assert.equal(
    (await upload(id, 0, notes, clientId, "Different")).status,
    409,
  );
  assert.equal((await send(id, 0, clientId, "Different")).status, 409);
});

test("removing a group attachment hides it and queues the file for deletion", async () => {
  await selected();
  const id = await group();
  const sent = await upload(id, 1, notes);
  const messageId = sent.body.data.id as string;
  const queued = () =>
    mongoose.connection.collection("mediadeletions").countDocuments();
  const before = await queued();
  const removed = await post(
    `/${id}/messages/${messageId}/action`,
    { action: "delete" },
    1,
  );
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(await queued(), before + 1);
  assert.equal(
    (await download(sent.body.data.attachment.path, 2)).status,
    404,
  );
  const row = (await get(`/${id}`, 2)).body.data.messages.at(-1);
  assert.equal(row.attachment, null);
  assert.equal(row.text, "Message removed");
});
