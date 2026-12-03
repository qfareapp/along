import { after, before, test, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.ADMIN_AUTH_MODE = "mfa";
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
const { createApp } = await import("./app.js");
const { User, Profile, RefreshSession, Message, Match, Conversation } =
  await import("./models.js");
const { tokens, verifyMemberToken } = await import("./auth.js");
const { eligibleProfile } = await import("./test-fixtures.js");
const { ensureMatch } = await import("./chat.js");
const { PushDevice, PushJob } = await import("./push.js");
const { config } = await import("./config.js");
let db: MongoMemoryReplSet;
const app = createApp();
before(
  async () => {
    db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(db.getUri());
    await Promise.all([
      User.init(),
      Profile.init(),
      RefreshSession.init(),
      Message.init(),
      Match.init(),
      Conversation.init(),
      PushDevice.init(),
      PushJob.init(),
    ]);
  },
  { timeout: 180000 },
);
after(async () => {
  mock.restoreAll();
  await mongoose.disconnect();
  await db?.stop();
});

test("F01 logout revokes the device's current and pre-refresh access JWTs while preserving another session", async () => {
  const user = await User.create({
    email: "sessions@example.test",
    name: "Sessions",
    birthDate: "1995-01-01",
    passwordHash: "fixture",
  });
  const first = await tokens(String(user._id)),
    second = await tokens(String(user._id));
  for (const [index, session] of [first, second].entries()) {
    assert.equal(
      (
        await request(app)
          .put("/api/v1/push-devices")
          .set("Authorization", `Bearer ${session.accessToken}`)
          .send({
            installationId: `session-installation-${index}`,
            token: `ExpoPushToken[session-token-${index}]`,
            platform: "android",
          })
      ).status,
      204,
    );
  }
  const rotated = await request(app)
    .post("/api/v1/auth/refresh")
    .send({ refreshToken: first.refreshToken });
  assert.equal(rotated.status, 200);
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: first.refreshToken })
    ).status,
    401,
  );
  const out = await request(app)
    .post("/api/v1/auth/logout")
    .set("Authorization", `Bearer ${first.accessToken}`)
    .send({ refreshToken: first.refreshToken });
  assert.equal(out.status, 204);
  await assert.rejects(verifyMemberToken(first.accessToken));
  await assert.rejects(verifyMemberToken(rotated.body.data.accessToken));
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: rotated.body.data.refreshToken })
    ).status,
    401,
  );
  assert.equal(
    String((await verifyMemberToken(second.accessToken))._id),
    String(user._id),
  );
  assert.equal(
    await PushDevice.countDocuments({
      installationId: "session-installation-0",
    }),
    0,
  );
  assert.equal(
    await PushDevice.countDocuments({
      installationId: "session-installation-1",
    }),
    1,
  );
});

let sequence = 0;
async function member() {
  const user = await User.create({
    email: `release-${++sequence}@example.test`,
    name: `Release ${sequence}`,
    birthDate: "1995-01-01",
    passwordHash: "fixture",
    emailVerified: true,
  });
  await eligibleProfile(user._id);
  return {
    id: String(user._id),
    headers: {
      Authorization: `Bearer ${(await tokens(String(user._id))).accessToken}`,
    },
  };
}
async function pair() {
  const a = await member(),
    b = await member();
  const id = (await ensureMatch(a.id, b.id))!;
  return { a, b, id };
}
test("F02 concurrent text retries persist once and altered content cannot reuse the submission", async () => {
  const { a, id } = await pair();
  const send = (text: string) =>
    request(app)
      .post(`/api/v1/conversations/${id}/messages`)
      .set(a.headers)
      .send({ text, clientId: "retry-message-0001" });
  const replies = await Promise.all([
    send("One logical message"),
    send("One logical message"),
  ]);
  assert.deepEqual(
    replies.map((r) => r.status),
    [201, 201],
    JSON.stringify(replies.map((r) => r.body)),
  );
  assert.equal(replies[0]!.body.data.id, replies[1]!.body.data.id);
  assert.equal(await Message.countDocuments({ conversation: id }), 1);
  assert.equal((await send("Changed message")).status, 409);
});

test("F03 push enqueue failure rolls message persistence back and retry commits one durable message/job", async () => {
  const { a, b, id } = await pair();
  const previous = config.PUSH_NOTIFICATIONS_ENABLED;
  config.PUSH_NOTIFICATIONS_ENABLED = true;
  await PushDevice.create({
    installationId: `installation-${b.id}`,
    token: `ExpoPushToken[${b.id}]`,
    user: b.id,
    sessionVersion: 0,
    expiresAt: new Date(Date.now() + 86400000),
  });
  const failing = mock.method(PushJob, "updateOne", async () => {
    throw new Error("Injected enqueue failure");
  });
  const send = () =>
    request(app)
      .post(`/api/v1/conversations/${id}/messages`)
      .set(a.headers)
      .send({ text: "Durable send", clientId: "retry-enqueue-0001" });
  try {
    assert.equal((await send()).status, 500);
    assert.equal(await Message.countDocuments({ conversation: id }), 0);
    failing.mock.restore();
    assert.equal((await send()).status, 201);
    assert.equal((await send()).status, 201);
    assert.equal(await Message.countDocuments({ conversation: id }), 1);
    assert.equal(await PushJob.countDocuments({ target: id }), 1);
  } finally {
    failing.mock.restore();
    config.PUSH_NOTIFICATIONS_ENABLED = previous;
  }
});

test("F04 backward pages retain all 250 messages and mark only returned messages read", async () => {
  const { a, b, id } = await pair();
  await Message.insertMany(
    Array.from({ length: 250 }, (_, i) => ({
      conversation: id,
      sender: a.id,
      text: `History ${i}`,
    })),
  );
  const get = (cursor?: string) =>
    request(app)
      .get(`/api/v1/conversations/${id}${cursor ? `?before=${cursor}` : ""}`)
      .set(b.headers);
  const first = await get();
  assert.equal(first.status, 200);
  assert.equal(first.body.data.messages.length, 100);
  assert.equal(
    await Message.countDocuments({ conversation: id, readAt: null }),
    150,
  );
  const second = await get(first.body.data.nextBefore),
    third = await get(second.body.data.nextBefore);
  assert.equal(second.body.data.messages.length, 100);
  assert.equal(third.body.data.messages.length, 50);
  assert.equal(third.body.data.nextBefore, null);
  assert.equal(
    new Set(
      [
        ...first.body.data.messages,
        ...second.body.data.messages,
        ...third.body.data.messages,
      ].map((m) => m.id),
    ).size,
    250,
  );
  assert.equal(
    await Message.countDocuments({ conversation: id, readAt: null }),
    0,
  );
});

test("F16 inbox pages use a stable tie-breaker and total unread includes conversations beyond the page", async () => {
  const a = await member();
  for (let i = 0; i < 5; i++) {
    const b = await member(),
      id = (await ensureMatch(a.id, b.id))!;
    await Message.create({ conversation: id, sender: b.id, text: "Unread" });
    await Conversation.updateOne(
      { _id: id },
      { $set: { updatedAt: new Date("2026-01-01") } },
      { timestamps: false },
    );
  }
  const first = await request(app)
    .get("/api/v1/conversations/inbox?limit=2")
    .set(a.headers);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.items.length, 2);
  assert.equal(first.body.data.totalUnread, 5);
  const ids = first.body.data.items.map((row) => row.id);
  let cursor = first.body.data.nextCursor;
  while (cursor) {
    const page = await request(app)
      .get(
        `/api/v1/conversations/inbox?limit=2&cursor=${encodeURIComponent(cursor)}`,
      )
      .set(a.headers);
    assert.equal(page.status, 200);
    ids.push(...page.body.data.items.map((row) => row.id));
    cursor = page.body.data.nextCursor;
  }
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
});

test("push registration accepts owned Android and iOS tokens and rejects unsupported platforms", async () => {
  const a = await member();
  const body = {
    installationId: `android-${a.id}`,
    token: `ExpoPushToken[android-${a.id}]`,
    platform: "android",
  };
  assert.equal(
    (await request(app).put("/api/v1/push-devices").set(a.headers).send(body))
      .status,
    204,
  );
  assert.equal(
    String(
      (await PushDevice.findOne({ installationId: body.installationId }))!.user,
    ),
    a.id,
  );
  assert.equal(
    (
      await request(app)
        .put("/api/v1/push-devices")
        .set(a.headers)
        .send({ ...body, platform: "web" })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(app)
        .put("/api/v1/push-devices")
        .set(a.headers)
        .send({ ...body, platform: "ios" })
    ).status,
    204,
  );
});

test("F17 email recovery is non-enumerating, one-use and revokes all older sessions", async () => {
  const localApp = createApp();
  const nodemailer = (await import("nodemailer")).default;
  const user = await User.create({
    email: "recovery@example.test",
    name: "Recovery",
    birthDate: "1995-01-01",
    passwordHash: "fixture",
  });
  const first = await tokens(String(user._id)),
    second = await tokens(String(user._id));
  let mail = "";
  const transport = mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (message: { text: string }) => {
      mail = message.text;
    },
  }));
  const previous = config.SMTP_URL;
  config.SMTP_URL = "smtp://test.invalid";
  try {
    const known = await request(localApp)
      .post("/api/v1/auth/password/request")
      .send({ email: user.email });
    const unknown = await request(localApp)
      .post("/api/v1/auth/password/request")
      .send({ email: "unknown@example.test" });
    assert.equal(known.status, 200);
    assert.deepEqual(known.body, unknown.body);
    const held = await request(localApp)
      .post("/api/v1/auth/password/request")
      .send({ email: user.email });
    assert.deepEqual(held.body, known.body);
    const limited = await request(localApp)
      .post("/api/v1/auth/password/request")
      .send({ email: user.email });
    assert.equal(limited.status, 429);
    assert.equal(typeof limited.body.error.message, "string");
    const code = /code is ([a-f0-9]{12})/.exec(mail)?.[1];
    assert.ok(code);
    const payload = {
      email: user.email,
      code,
      password: "new-password-for-recovery",
    };
    const reset = await request(localApp)
      .post("/api/v1/auth/password/reset")
      .send(payload);
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    await assert.rejects(verifyMemberToken(first.accessToken));
    await assert.rejects(verifyMemberToken(second.accessToken));
    assert.equal(
      (
        await request(localApp)
          .post("/api/v1/auth/password/reset")
          .send(payload)
      ).status,
      400,
    );
    assert.equal(
      (
        await request(localApp)
          .post("/api/v1/auth/login")
          .send({ email: user.email, password: payload.password })
      ).status,
      200,
    );
    const stored = await User.findById(user._id).select(
      "+passwordResetHash +passwordResetExpiresAt",
    );
    assert.equal(stored!.passwordResetHash, undefined);
    assert.equal(stored!.passwordResetExpiresAt, undefined);
  } finally {
    transport.mock.restore();
    config.SMTP_URL = previous;
  }
});

test("F08 support ticket cleanup observes the published 180-day last-update retention", async () => {
  const { SupportTicket } = await import("./admin/models.js");
  const { cleanupDeletedAccounts } = await import("./account-deletion.js");
  const a = await member(),
    now = new Date();
  const old = await SupportTicket.create({
    user: a.id,
    subject: "Old request",
    text: "Retained support text",
    updatedAt: new Date(+now - 181 * 86400000),
  });
  await SupportTicket.updateOne(
    { _id: old._id },
    { $set: { updatedAt: new Date(+now - 181 * 86400000) } },
    { timestamps: false },
  );
  const recent = await SupportTicket.create({
    user: a.id,
    subject: "Current request",
    text: "Recent support text",
    updatedAt: now,
  });
  await cleanupDeletedAccounts(now);
  assert.equal(await SupportTicket.exists({ _id: old._id }), null);
  assert.ok(await SupportTicket.exists({ _id: recent._id }));
});

test("F14 documents validate actual bytes and reject disguised executable/active content", async () => {
  const { validateDocument } = await import("./document-validation.js");
  assert.doesNotThrow(() =>
    validateDocument(
      Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
      "application/pdf",
    ),
  );
  assert.doesNotThrow(() =>
    validateDocument(Buffer.from("Names,Count\nAlong,2\n"), "text/csv"),
  );
  assert.throws(() =>
    validateDocument(Buffer.from("MZ executable"), "application/pdf"),
  );
  assert.throws(() =>
    validateDocument(
      Buffer.from("%PDF-1.7\n/JavaScript (code)\n%%EOF"),
      "application/pdf",
    ),
  );
  assert.throws(() =>
    validateDocument(
      Buffer.from("<html><script>code</script></html>"),
      "text/plain",
    ),
  );
  assert.throws(() => validateDocument(Buffer.from([0, 1, 2]), "text/csv"));
  assert.throws(() =>
    validateDocument(
      Buffer.from("not a zip"),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
  );
});

test("F13 diagnostics exclude sensitive payloads and retain only coarse error metadata", async () => {
  const { ClientDiagnostic, requestMetrics } =
    await import("./observability.js");
  const a = await member(),
    input = {
      kind: "render",
      platform: "android",
      version: "1.0.0",
      errorType: "TypeError",
    };
  assert.equal(
    (await request(app).post("/api/v1/diagnostics").send(input)).status,
    401,
  );
  const result = await request(app)
    .post("/api/v1/diagnostics")
    .set(a.headers)
    .send(input);
  assert.equal(result.status, 204);
  assert.ok(result.headers["x-request-id"]);
  assert.equal(
    (
      await request(app)
        .post("/api/v1/diagnostics")
        .set(a.headers)
        .send({ ...input, message: "Private text" })
    ).status,
    400,
  );
  const record = await ClientDiagnostic.findOne().lean();
  assert.ok(record);
  assert.equal("user" in record, false);
  assert.equal("message" in record, false);
  assert.equal("stack" in record, false);
  assert.ok(requestMetrics().requests > 0);
});

test("F17 incorrect, expired and exhausted recovery codes cannot reset credentials", async () => {
  const { digest } = await import("./auth.js");
  const user = await User.create({
    email: "recovery-limits@example.test",
    name: "Recovery limits",
    birthDate: "1995-01-01",
    passwordHash: "unchanged",
  });
  const code = "abcdef123456",
    hash = digest(`${user._id}:${code}:${config.JWT_SECRET}`);
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordResetHash: hash,
        passwordResetExpiresAt: new Date(Date.now() + 60000),
        passwordResetAttempts: 0,
      },
    },
  );
  const reset = (attempt: string) =>
    request(app).post("/api/v1/auth/password/reset").send({
      email: user.email,
      code: attempt,
      password: "new-and-valid-password",
    });
  for (let i = 0; i < 5; i++)
    assert.equal((await reset("000000000000")).status, 400);
  assert.equal((await reset(code)).status, 400);
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordResetAttempts: 0,
        passwordResetExpiresAt: new Date(Date.now() - 1000),
      },
    },
  );
  assert.equal((await reset(code)).status, 400);
  assert.equal(
    (await User.findById(user._id).select("+passwordHash"))!.passwordHash,
    "unchanged",
  );
});

test("F01 refresh-only logout also revokes access and consumed tokens cannot rotate twice", async () => {
  const user = await User.create({
    email: "rotation@example.test",
    name: "Rotation",
    birthDate: "1995-01-01",
    passwordHash: "fixture",
  });
  const session = await tokens(String(user._id));
  const results = await Promise.all(
    [1, 2].map(() =>
      request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: session.refreshToken }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
  const rotated = results.find((r) => r.status === 200)!.body.data;
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/logout")
        .send({ refreshToken: rotated.refreshToken })
    ).status,
    204,
  );
  await assert.rejects(verifyMemberToken(session.accessToken));
  await assert.rejects(verifyMemberToken(rotated.accessToken));
});

test("F07 failed profile creation rolls signup back, leaving the email available for a complete retry", async () => {
  const input = {
    email: "rollback@example.test",
    name: "Rollback",
    password: "a-long-test-password",
    birthDate: "1995-01-01",
    acceptTerms: true,
  };
  const failing = mock.method(Profile, "create", async () => {
    throw new Error("Injected profile failure");
  });
  try {
    assert.equal(
      (await request(app).post("/api/v1/auth/register").send(input)).status,
      500,
    );
  } finally {
    failing.mock.restore();
  }
  assert.equal(await User.countDocuments({ email: input.email }), 0);
  const retry = await request(app).post("/api/v1/auth/register").send(input);
  assert.equal(retry.status, 201, JSON.stringify(retry.body));
  assert.equal(
    await Profile.countDocuments({ user: retry.body.data.user.id }),
    1,
  );
  assert.equal(
    await RefreshSession.countDocuments({ user: retry.body.data.user.id }),
    1,
  );
});
