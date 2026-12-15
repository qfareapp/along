import crypto from "node:crypto";
import { config } from "./config.js";
import { emailTransport } from "./email.js";
import { invitationDigest } from "./restaurant-partner-router.js";

export function preparePartnerInvitation() {
  const base = new URL(config.RESTAURANT_PORTAL_URL);
  if (config.NODE_ENV === "production" && base.protocol !== "https:") throw Object.assign(new Error("The restaurant portal must use HTTPS."), { status: 503 });
  const token = crypto.randomBytes(32).toString("base64url");
  const url = new URL(`${base.pathname.replace(/\/$/, "")}/activate`, base.origin);
  url.hash = `token=${token}`;
  return { hash: invitationDigest(token), expiresAt: new Date(Date.now() + 48 * 3600000), url: url.toString() };
}
export async function sendPartnerInvitation(email: string, name: string, url: string) {
  const transport = emailTransport();
  if (!transport) return false;
  try {
    await transport.sendMail({ from: config.EMAIL_FROM, to: email, subject: "Your Along restaurant partner invitation", text: `Hello ${name},\n\nAlong has invited your restaurant to join the partner portal. Activate your account using this link within 48 hours:\n${url}\n\nIf you need help, contact Along support.\n\nAlong` });
    return true;
  } catch { return false; }
}
