import crypto from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { config } from "./config.js";
import { RefreshSession, User } from "./models.js";

export type AuthedRequest = Request & { userId?: string; sessionId?: string };
// Share validation only within this HTTP request. A later request must check
// account status and session revocation again, even when it uses the same JWT.
const requestMembers = new WeakMap<
  Request,
  Promise<Awaited<ReturnType<typeof verifyMemberToken>> | null>
>();
export function requestMember(req: Request) {
  let member = requestMembers.get(req);
  if (!member) {
    const raw = req.headers.authorization;
    member = raw?.startsWith("Bearer ")
      ? verifyMemberToken(raw.slice(7)).catch(() => null)
      : Promise.resolve(null);
    requestMembers.set(req, member);
  }
  return member;
}
export const digest = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");
export async function tokens(
  userId: string,
  transaction?: mongoose.ClientSession,
) {
  const owner = await User.findOne({
    _id: userId,
    status: "active",
    adminRole: null,
  }).session(transaction ?? null);
  if (!owner)
    throw Object.assign(new Error("Account unavailable."), { status: 401 });
  if (!config.JWT_SECRET)
    throw Object.assign(new Error("Authentication is not configured."), {
      status: 503,
    });
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const [session] = await RefreshSession.create(
    [
      {
        user: userId,
        tokenHash: digest(refreshToken),
        expiresAt: new Date(Date.now() + 30 * 86400000),
      },
    ],
    { session: transaction },
  );
  const accessToken = signAccess(
    userId,
    owner.sessionVersion ?? 0,
    String(session!._id),
  );
  return { accessToken, refreshToken, expiresIn: 900 };
}
function signAccess(userId: string, version: number, sessionId: string) {
  if (!config.JWT_SECRET)
    throw Object.assign(new Error("Authentication unavailable."), {
      status: 503,
    });
  return jwt.sign(
    { sub: userId, sv: version, sid: sessionId },
    config.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
      issuer: "along",
      audience: "along-mobile",
    },
  );
}
/** Rotate the secret on the same session; logout also revokes earlier access JWTs. */
export async function rotateTokens(previous: string) {
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const session = await RefreshSession.findOneAndUpdate(
    { tokenHash: digest(previous), expiresAt: { $gt: new Date() } },
    { $set: { tokenHash: digest(refreshToken) } },
    { new: true },
  );
  const owner =
    session &&
    (await User.findOne({
      _id: session.user,
      status: "active",
      adminRole: null,
    }));
  if (!session || !owner)
    throw Object.assign(new Error("Session expired."), { status: 401 });
  return {
    accessToken: signAccess(
      String(owner._id),
      owner.sessionVersion ?? 0,
      String(session._id),
    ),
    refreshToken,
    expiresIn: 900,
  };
}
export async function revokeSession(
  refreshToken: string,
  accessToken?: string,
) {
  const revoked: { id: string; user: string }[] = [];
  const consumed = await RefreshSession.findOneAndDelete({
    tokenHash: digest(refreshToken),
  });
  if (consumed)
    revoked.push({ id: String(consumed._id), user: String(consumed.user) });
  if (accessToken && config.JWT_SECRET) {
    let payload;
    try {
      // Expired, correctly signed credentials may revoke their own session, never grant access.
      payload = jwt.verify(accessToken, config.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: "along",
        audience: "along-mobile",
        ignoreExpiration: true,
      });
    } catch {
      payload = null;
    }
    if (
      payload &&
      typeof payload !== "string" &&
      typeof payload.sid === "string" &&
      mongoose.isObjectIdOrHexString(payload.sid) &&
      typeof payload.sub === "string"
    ) {
      await RefreshSession.deleteOne({ _id: payload.sid, user: payload.sub });
      revoked.push({ id: payload.sid, user: payload.sub });
    }
  }
  if (revoked.length) {
    const { PushDevice } = await import("./push.js");
    await PushDevice.deleteMany({
      $or: revoked.flatMap((session) => [
        { user: session.user, sessionId: session.id },
        { user: session.user, sessionId: { $exists: false } },
      ]),
    });
  }
}
export async function authenticate(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  if (!config.JWT_SECRET) {
    res.status(503).json({
      error: {
        code: "AUTH_UNCONFIGURED",
        message: "Set JWT_SECRET on the API server.",
      },
    });
    return;
  }
  try {
    const user = await requestMember(req);
    const staffPaths = req.baseUrl === "/api/v1/experience-redemptions" && ((req.method === "GET" && /^\/staff\/(?:access|bookings|requests(?:\/[a-f\d]{24})?)$/i.test(req.path)) || (req.method === "POST" && /^(?:\/staff\/coupon-lookup|\/bookings\/[a-f\d]{24}\/confirm|\/coupons\/[a-f\d]{24}\/start|\/[a-f\d]{24}\/fallback\/[a-f\d]{24}\/pin|\/[a-f\d]{24}\/complete)$/i.test(req.path)));
    if (!user || (user.businessOnly && !req.baseUrl.startsWith("/api/v1/business") && !staffPaths)) throw new Error();
    if (!user.lastActiveAt || Date.now() - user.lastActiveAt.getTime() > 60000)
      await User.updateOne({ _id: user._id }, { lastActiveAt: new Date() });
    req.userId = String(user._id);
    const claims = jwt.decode(req.headers.authorization!.slice(7));
    if (claims && typeof claims !== "string" && typeof claims.sid === "string")
      req.sessionId = claims.sid;
    next();
  } catch {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Please sign in again." },
    });
  }
}
/** Shared by HTTP and game sockets; revoked sessions are checked on every event. */
export async function verifyMemberToken(token: string) {
  if (!config.JWT_SECRET) throw new Error("Authentication unavailable.");
  const payload = jwt.verify(token, config.JWT_SECRET, {
    algorithms: ["HS256"],
    issuer: "along",
    audience: "along-mobile",
  });
  if (
    typeof payload === "string" ||
    !payload.sub ||
    typeof payload.sid !== "string" ||
    !mongoose.isObjectIdOrHexString(payload.sid)
  )
    throw new Error();
  if (
    !(await RefreshSession.exists({
      _id: payload.sid,
      user: payload.sub,
      expiresAt: { $gt: new Date() },
    }))
  )
    throw new Error();
  const user = await User.findOne({
    _id: payload.sub,
    status: "active",
    adminRole: null,
  });
  if (!user || (payload.sv ?? 0) !== (user.sessionVersion ?? 0))
    throw new Error();
  return user;
}
