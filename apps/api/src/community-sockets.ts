import type { Server } from "socket.io";
import { z } from "zod";
import { verifyMemberToken } from "./auth.js";
import { completion } from "./onboarding.js";
import {
  communityAccess,
  communityEvents,
  sendCommunityMessage,
} from "./community-service.js";
import { communityMessageInput } from "./communities.js";
import { authorisePlanGroup } from "./plan-group-service.js";
import { openConversation } from "./chat.js";
import { chatEvents } from "./chat-events.js";

/** Sockets carry invalidations, not message bodies: REST always reapplies blocks and history boundaries. */
export function attachCommunitySockets(io: Server, options: { recheckMs?: number } = {}) {
  const namespace = io.of("/communities");
  namespace.use(async (socket, next) => {
    try {
      const token = z
        .string()
        .min(1)
        .max(4096)
        .parse(socket.handshake.auth?.token);
      const user = await verifyMemberToken(token);
      if (!(await completion(String(user._id))).activated) throw new Error();
      socket.data.token = token;
      socket.data.userId = String(user._id);
      next();
    } catch {
      next(new Error("Please sign in to use Communities."));
    }
  });
  namespace.on("connection", (socket) => {
    let started = Date.now(),
      actions = 0;
    const run = async (
      work: () => Promise<unknown>,
      ack?: (result: unknown) => void,
    ) => {
      try {
        if (Date.now() - started >= 60000) {
          started = Date.now();
          actions = 0;
        }
        if (++actions > 60) throw new Error("Please wait before trying again.");
        await verifyMemberToken(socket.data.token);
        if (!(await completion(socket.data.userId)).activated)
          throw new Error("Complete your profile to continue.");
        const data = await work();
        if (typeof ack === "function") ack({ ok: true, data });
      } catch (error) {
        if (typeof ack === "function")
          ack({
            ok: false,
            error:
              error instanceof Error ? error.message : "Community unavailable.",
          });
      }
    };
    socket.on(
      "community:subscribe",
      (input: unknown, ack?: (r: unknown) => void) =>
        void run(async () => {
          const { communityId } = z
            .object({ communityId: z.string() })
            .parse(input);
          await communityAccess(socket.data.userId, communityId);
          for (const room of socket.rooms)
            if (room.startsWith("community:")) await socket.leave(room);
          await socket.join(`community:${communityId}`);
          return { communityId };
        }, ack),
    );
    socket.on("community:unsubscribe", () => {
      for (const room of socket.rooms)
        if (room.startsWith("community:")) void socket.leave(room);
    });
    socket.on(
      "event:subscribe",
      (input: unknown, ack?: (r: unknown) => void) =>
        void run(async () => {
          const { groupId } = z.object({ groupId: z.string() }).parse(input);
          await authorisePlanGroup(socket.data.userId, groupId);
          for (const room of socket.rooms)
            if (room.startsWith("event:")) await socket.leave(room);
          await socket.join(`event:${groupId}`);
          return { groupId };
        }, ack),
    );
    socket.on(
      "chat:subscribe",
      (input: unknown, ack?: (r: unknown) => void) =>
        void run(async () => {
          const { conversationId } = z.object({ conversationId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(input);
          await openConversation(socket.data.userId, conversationId);
          for (const room of socket.rooms)
            if (room.startsWith("chat:")) await socket.leave(room);
          await socket.join(`chat:${conversationId}`);
          return { conversationId };
        }, ack),
    );
    socket.on(
      "community:message:send",
      (input: unknown, ack?: (r: unknown) => void) =>
        void run(async () => {
          const { communityId, ...message } = communityMessageInput
            .extend({ communityId: z.string() })
            .parse(input);
          return sendCommunityMessage(socket.data.userId, communityId, message);
        }, ack),
    );
  });
  const publish = async (id: string) => {
    const sockets = await namespace.in(`community:${id}`).fetchSockets();
    await Promise.all(
      sockets.map(async (socket) => {
        try {
          await verifyMemberToken(socket.data.token);
          await communityAccess(socket.data.userId, id);
          socket.emit("community:changed", { communityId: id });
        } catch {
          await socket.leave(`community:${id}`);
          socket.emit("community:access-revoked", { communityId: id });
        }
      }),
    );
  };
  const changed = (id: string) => {
    void publish(id).catch(() => {});
  };
  const publishGroup = async (id: string, notify = true) => {
    const sockets = await namespace.in(`event:${id}`).fetchSockets();
    await Promise.all(
      sockets.map(async (socket) => {
        try {
          await verifyMemberToken(socket.data.token);
          await authorisePlanGroup(socket.data.userId, id);
          if (notify) socket.emit("event:changed", { groupId: id });
        } catch (error) {
          const status = typeof error === "object" && error !== null && "status" in error ? (error as { status?: unknown }).status : undefined;
          if (status === 401 || status === 403 || status === 404) {
            await socket.leave(`event:${id}`);
            socket.emit("event:access-revoked", { groupId: id });
          } else {
            // No chat update is emitted until authorization succeeds. Older clients can
            // remain subscribed and recover automatically on the next check.
            socket.emit("event:recheck", { groupId: id });
          }
        }
      }),
    );
  };
  const groupChanged = (id: string) => {
    void publishGroup(id).catch(() => {});
  };
  const publishChat = async (id: string, notify: boolean) => {
    const sockets = await namespace.in(`chat:${id}`).fetchSockets();
    await Promise.all(sockets.map(async (socket) => {
      try {
        await verifyMemberToken(socket.data.token);
        await openConversation(socket.data.userId, id);
        if (notify) socket.emit("chat:changed", { conversationId: id });
      } catch {
        await socket.leave(`chat:${id}`);
        socket.emit("chat:access-revoked", { conversationId: id });
      }
    }));
  };
  const chatChanged = (id: string) => { void publishChat(id, true).catch(() => {}); };
  function recheckChats() {
    const ids = new Set([...namespace.sockets.values()].flatMap((socket) =>
      [...socket.rooms].filter((room) => room.startsWith("chat:")).map((room) => room.slice(5)),
    ));
    for (const id of ids) void publishChat(id, false).catch(() => {});
  }
  function recheckEvents() {
    const groups = new Set(
      [...namespace.sockets.values()].flatMap((s) =>
        [...s.rooms]
          .filter((r) => r.startsWith("event:"))
          .map((r) => r.slice(6)),
      ),
    );
    for (const id of groups) groupChanged(id);
  }
  const privacyChanged = () => {
    const ids = new Set(
      [...namespace.sockets.values()].flatMap((s) =>
        [...s.rooms]
          .filter((r) => r.startsWith("community:"))
          .map((r) => r.slice(10)),
      ),
    );
    for (const id of ids) changed(id);
    recheckEvents();
    recheckChats();
  };
  chatEvents.on("changed", chatChanged);
  communityEvents.on("changed", changed);
  communityEvents.on("group-changed", groupChanged);
  communityEvents.on("privacy-changed", privacyChanged);
  const timer = setInterval(() => {
    const ids = new Set(
      [...namespace.sockets.values()].flatMap((s) =>
        [...s.rooms]
          .filter((r) => r.startsWith("community:"))
          .map((r) => r.slice(10)),
      ),
    );
    for (const id of ids) changed(id);
    const groups = new Set(
      [...namespace.sockets.values()].flatMap((s) =>
        [...s.rooms]
          .filter((r) => r.startsWith("event:"))
          .map((r) => r.slice(6)),
      ),
    );
    // Periodically recheck access without broadcasting unchanged threads.
    for (const id of groups) void publishGroup(id, false).catch(() => {});
    recheckChats();
  }, options.recheckMs ?? 10000);
  timer.unref();
  return () => {
    clearInterval(timer);
    chatEvents.off("changed", chatChanged);
    communityEvents.off("changed", changed);
    communityEvents.off("group-changed", groupChanged);
    communityEvents.off("privacy-changed", privacyChanged);
  };
}
