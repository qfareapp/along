// Local load-test server only. Never imports the production startup/worker entrypoint.
import crypto from "node:crypto";
import { monitorEventLoopDelay } from "node:perf_hooks";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
const uri = process.env.MONGODB_URI ?? "";
if (
  !/^mongodb:\/\/127\.0\.0\.1:/.test(uri) ||
  process.env.ALONG_LOCAL_LOAD !== "true"
)
  throw new Error("Load server requires a disposable loopback database.");
const { createApp } = await import("../src/app.js");
const {
  User,
  Profile,
  ProfilePhoto,
  RefreshSession,
  Match,
  Conversation,
  Message,
} = await import("../src/models.js");
const { Community, CommunityMembership, CommunityMessage } =
  await import("../src/community-models.js");
const { eligibleProfile } = await import("../src/test-fixtures.js");
await mongoose.connect(uri, { maxPoolSize: 30 });
await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
const count = 500,
  users = await User.insertMany(
    Array.from({ length: count }, (_, i) => ({
      name: `Load Member ${i}`,
      email: `load-${i}@example.test`,
      passwordHash: "not-a-login-password",
      birthDate: new Date("1995-01-01"),
      emailVerified: true,
    })),
  );
const sample = await eligibleProfile(users[0]!._id);
const template = sample!.toObject();
const photos = await ProfilePhoto.insertMany(
  users
    .slice(1)
    .map((user) => ({
      owner: user._id,
      bytes: Buffer.from("fixture-only"),
      contentType: "image/jpeg",
    })),
);
await Profile.insertMany(
  users
    .slice(1)
    .map((user, i) => ({
      ...template,
      _id: new mongoose.Types.ObjectId(),
      user: user._id,
      photos: [String(photos[i]!._id)],
    })),
);
const pairs: [number, number][] = [];
for (let i = 0; i < count; i++)
  for (let step = 1; step <= 5; step++) pairs.push([i, (i + step) % count]);
const matches = await Match.insertMany(
  pairs.map(([a, b]) => ({
    users: [users[a]!._id, users[b]!._id],
    pairKey: [String(users[a]!._id), String(users[b]!._id)].sort().join(":"),
    active: true,
  })),
);
const conversations = await Conversation.insertMany(
  matches.map((match) => ({ match: match._id })),
);
for (let offset = 0; offset < conversations.length; offset += 100) {
  await Message.insertMany(
    conversations
      .slice(offset, offset + 100)
      .flatMap((conversation, j) =>
        Array.from({ length: 20 }, (_, k) => ({
          conversation: conversation._id,
          sender: users[pairs[offset + j]![k % 2]!]!._id,
          text: `Synthetic history ${k}`,
          readAt: k < 15 ? new Date() : null,
        })),
      ),
  );
}
const community = await Community.create({
  name: "Load Test Community",
  slug: "isolated-load",
  description: "Synthetic test only",
  category: "travel",
  memberCount: count,
  lastSequence: 1000,
});
await CommunityMembership.insertMany(
  users.map((user) => ({
    community: community._id,
    user: user._id,
    joinedAfter: 0,
    lastReadSequence: 950,
  })),
);
await CommunityMessage.insertMany(
  Array.from({ length: 1000 }, (_, i) => ({
    community: community._id,
    sender: users[i % count]!._id,
    clientId: `seed-${i}`,
    sequence: i + 1,
    text: `Synthetic community history ${i}`,
  })),
);
const sessions = await RefreshSession.insertMany(
  users.map((user) => ({
    user: user._id,
    tokenHash: crypto.randomBytes(32).toString("hex"),
    expiresAt: new Date(Date.now() + 3600000),
  })),
);
const actors = users.map((user, i) => ({
  id: String(user._id),
  thread: String(conversations[i * 5]!._id),
  token: jwt.sign(
    { sub: String(user._id), sv: 0, sid: String(sessions[i]!._id) },
    process.env.JWT_SECRET!,
    {
      algorithm: "HS256",
      expiresIn: "1h",
      issuer: "along",
      audience: "along-mobile",
    },
  ),
}));
const server = createApp().listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const port = (server.address() as { port: number }).port;
process.send?.({
  kind: "ready",
  port,
  actors,
  community: String(community._id),
  fixture: {
    users: count,
    conversations: conversations.length,
    directMessages: conversations.length * 20,
    communityMembers: count,
    communityMessages: 1000,
  },
});
const delay = monitorEventLoopDelay({ resolution: 20 });
delay.enable();
let previous = process.cpuUsage(),
  last = performance.now();
const timer = setInterval(() => {
  const cpu = process.cpuUsage(),
    now = performance.now();
  process.send?.({
    kind: "sample",
    rssMb: process.memoryUsage().rss / 1048576,
    heapMb: process.memoryUsage().heapUsed / 1048576,
    cpuOneCorePct:
      (cpu.user - previous.user + (cpu.system - previous.system)) /
      (now - last) /
      10,
    eventLoopP95Ms: delay.percentile(95) / 1e6,
  });
  previous = cpu;
  last = now;
  delay.reset();
}, 1000);
process.on("message", async (message) => {
  if ((message as { kind?: string }).kind !== "stop") return;
  clearInterval(timer);
  delay.disable();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await mongoose.disconnect();
  process.exit(0);
});
