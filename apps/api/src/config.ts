import "dotenv/config";
import { z } from "zod";

// Configuration is loaded at startup; the development watcher includes .env.
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  MONGODB_URI: z.string().optional(),
  GOOGLE_PLACES_API_KEY: z.preprocess(v => v === "" ? undefined : v, z.string().trim().min(1).optional()),
  GOOGLE_MAPS_STATIC_API_KEY: z.preprocess(v => v === "" ? undefined : v, z.string().trim().min(1).optional()),
  PUSH_NOTIFICATIONS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  OPERATIONS_ALERT_URL: z
    .url()
    .refine(
      (value) => value.startsWith("https://"),
      "Alert endpoint must use HTTPS.",
    )
    .optional(),
  PHOTO_STORAGE: z.enum(["auto", "mongodb", "cloudinary"]).default("auto"),
  RESTAURANT_PARTNERS_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  RESTAURANT_PUBLICATION_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  RESTAURANT_PORTAL_URL: z.url().default("http://localhost:3000/restaurant"),
  RESTAURANT_PARTNER_TERMS_URL: z.preprocess((v) => v === "" ? undefined : v, z.url().refine((v) => { const url = new URL(v); return url.protocol === "https:" || (process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)); }, "Terms must use HTTPS, except for a local development preview.").optional()),
  RESTAURANT_PARTNER_TERMS_VERSION: z.preprocess((v) => v === "" ? undefined : v, z.string().trim().min(1).max(80).optional()),
  EXPERIENCES_REDEMPTION_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  PHOTO_MATCH_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  PHOTO_MATCH_REGION: z.string().default("ap-south-1"),
  IMAGE_MODERATION_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  IMAGE_MODERATION_REGION: z.string().default("ap-south-1"),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  SMTP_URL: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default("Along <no-reply@along.local>"),
  EMAIL_VERIFICATION_REQUIRED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  JWT_SECRET: z.string().min(32).optional(),
  CORS_ORIGINS: z.string().default("http://localhost:8081"),
  ADMIN_ORIGIN: z.url().default("http://localhost:3000"),
  ADMIN_AUTH_MODE: z.enum(["mfa", "env"]).default("mfa"),
  ADMIN_EMAIL_PASSWORD_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  ADMIN_EMAIL_PASSWORD_TARGET: z.preprocess(v => v === "" ? undefined : v, z.email().transform(v => v.toLowerCase()).optional()),
  ADMIN_EMAIL: z
    .email()
    .transform((value) => value.toLowerCase())
    .optional(),
  ADMIN_PASSWORD: z.string().min(6).max(72).optional(),
  ADMIN_NAME: z.string().trim().min(2).max(60).default("Along Admin"),
  ADMIN_ENCRYPTION_KEY: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
  ),
});
export const config = schema.parse(process.env);
if (config.ADMIN_AUTH_MODE === "env") {
  if (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD)
    throw new Error(
      "Set ADMIN_EMAIL and ADMIN_PASSWORD (6+ characters) in the API environment.",
    );
  if (!config.JWT_SECRET)
    throw new Error("Set JWT_SECRET before enabling environment admin login.");
}
if (
  config.NODE_ENV === "production" &&
  (!config.MONGODB_URI || !config.JWT_SECRET)
) {
  throw new Error(
    "Production requires MONGODB_URI and a JWT_SECRET of at least 32 characters.",
  );
}
