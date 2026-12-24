import crypto from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { config } from "../config.js";
import { emailTransport } from "../email.js";
import { User } from "../models.js";
import { AdminEmailCredential, AdminEmailPasswordChallenge, AdminSession, AuditLog } from "./models.js";
import { seedRoles } from "./permissions.js";
import { fail, requireOrigin, type AdminRequest } from "./security.js";

type SendCode = (email: string, code: string) => Promise<void>;
const sendCode: SendCode = async (email, code) => {
  const transport = emailTransport();
  if (!transport) throw fail(503, "Admin email delivery is not configured.");
  await transport.sendMail({ from: config.EMAIL_FROM, to: email, subject: "Along admin password setup code", text: `Your Along admin password setup or reset code is ${code}. It expires in 10 minutes. If you did not request this, ignore it. Never share the code.` });
};
const codeHash = (email: string, code: string) => crypto.createHmac("sha256", config.JWT_SECRET!).update(`along-admin-password:${email}:${code}`).digest("hex");
const emailInput = z.string().trim().pipe(z.email().max(254)).transform(v => v.toLowerCase());
const invalid = () => fail(400, "The code is invalid, expired, or already used. Request a new code.");
function enabled() {
  if (config.ADMIN_AUTH_MODE !== "env" || !config.ADMIN_EMAIL_PASSWORD_ENABLED || !config.ADMIN_EMAIL || !config.JWT_SECRET)
    throw fail(503, "Admin email password setup is not enabled. Contact the administrator.");
}
export function adminEmailPasswordRouter(send: SendCode = sendCode) {
  const router = Router();
  router.post("/request", requireOrigin, rateLimit({ windowMs: 60000, limit: 3 }), async (req, res) => {
    enabled();
    const { email } = z.object({ email: emailInput }).strict().parse(req.body);
    const message = "If this address is configured for admin access, a code will be sent.";
    if (email !== (config.ADMIN_EMAIL_PASSWORD_TARGET ?? config.ADMIN_EMAIL)) { res.json({ data: { message } }); return; }
    await AdminEmailPasswordChallenge.init();
    const now = new Date(), code = crypto.randomInt(0, 100000000).toString().padStart(8, "0"), hash = codeHash(email, code);
    try {
      await AdminEmailPasswordChallenge.findOneAndUpdate(
        { email, $and: [
          { $or: [{ requestedAt: { $lte: new Date(+now - 60000) } }, { requestedAt: { $exists: false } }] },
          { $or: [{ sendCount: { $lt: 5 } }, { windowStartedAt: { $lte: new Date(+now - 3600000) } }, { windowStartedAt: { $exists: false } }] },
        ] },
        [{ $set: {
          email: { $literal: email }, codeHash: hash, attempts: 0, requestedAt: now, expiresAt: new Date(+now + 600000), cleanupAt: new Date(+now + 3600000),
          windowStartedAt: { $cond: [{ $lte: [{ $ifNull: ["$windowStartedAt", new Date(0)] }, new Date(+now - 3600000)] }, now, "$windowStartedAt"] },
          sendCount: { $cond: [{ $lte: [{ $ifNull: ["$windowStartedAt", new Date(0)] }, new Date(+now - 3600000)] }, 1, { $add: [{ $ifNull: ["$sendCount", 0] }, 1] }] },
        } }],
        { upsert: true, new: true },
      );
    } catch (error) {
      if ((error as {code?: number}).code === 11000) throw fail(429, "Please wait at least one minute between requests, with at most five per hour.");
      throw error;
    }
    try { await send(email, code); }
    catch {
      await AdminEmailPasswordChallenge.updateOne({ email, codeHash: hash }, { $set: { expiresAt: now } });
      throw fail(503, "Could not send an admin setup code. Check email delivery and try again.");
    }
    res.json({ data: { message } });
  });
  router.post("/reset", requireOrigin, rateLimit({ windowMs: 15 * 60000, limit: 20 }), async (req, res) => {
    enabled();
    const { email, code, password } = z.object({
      email: emailInput, code: z.string().trim().regex(/^\d{8}$/),
      password: z.string().min(16).max(72).refine(v => Buffer.byteLength(v, "utf8") <= 72, "Password must be at most 72 bytes."),
    }).strict().parse(req.body);
    if (email !== (config.ADMIN_EMAIL_PASSWORD_TARGET ?? config.ADMIN_EMAIL)) throw invalid();
    const expected = codeHash(email, code);
    const challenge = await AdminEmailPasswordChallenge.findOneAndUpdate(
      { email, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } }, { new: true },
    ).select("+codeHash").lean();
    if (!challenge || challenge.codeHash.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(challenge.codeHash), Buffer.from(expected))) throw invalid();
    const passwordHash = await bcrypt.hash(password, 12);
    const unusedHash = await bcrypt.hash(crypto.randomBytes(32).toString("base64url"), 12);
    await seedRoles();
    await mongoose.connection.transaction(async session => {
      const used = await AdminEmailPasswordChallenge.deleteOne({ _id: challenge._id, email, codeHash: expected, expiresAt: { $gt: new Date() } }, { session });
      if (!used.deletedCount) throw invalid();
      let user = await User.findOne({ email }).session(session);
      if (user && (!user.adminRole || user.status !== "active")) throw fail(409, "This address cannot be used for admin setup. Contact the administrator.");
      if (!user) {
        const created = await User.create([{ email, name: config.ADMIN_NAME, adminRole: "super-admin", passwordHash: unusedHash, emailVerified: true }], { session });
        user = created[0];
      }
      await AdminEmailCredential.findOneAndUpdate({ email }, { $set: { email, user: user._id, passwordHash } }, { upsert: true, session, runValidators: true });
      await AdminSession.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
      await AuditLog.create([{ admin: user._id, action: "admin.email_password_set", targetType: "User", targetId: String(user._id), outcome: "success", requestId: (req as AdminRequest).requestId }], { session });
    });
    res.json({ data: { reset: true } });
  });
  return router;
}
