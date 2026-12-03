import crypto from "node:crypto";
import type { RequestHandler } from "express";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose, { Schema } from "mongoose";
import { z } from "zod";
import { authenticate } from "./auth.js";
import { memberRateKey } from "./rate-limits.js";
import { config } from "./config.js";

export const ClientDiagnostic = mongoose.model(
  "ClientDiagnostic",
  new Schema({
    kind: {
      type: String,
      enum: ["render", "uncaught", "promise"],
      required: true,
    },
    platform: { type: String, enum: ["android", "ios", "web"], required: true },
    version: { type: String, required: true, maxlength: 40 },
    errorType: { type: String, required: true },
    createdAt: {
      type: Date,
      default: Date.now,
      index: { expireAfterSeconds: 7 * 86400 },
    },
  }),
);
const metrics = {
  startedAt: new Date().toISOString(),
  requests: 0,
  errors5xx: 0,
  slowRequests: 0,
  latencyBuckets: [0, 0, 0, 0, 0],
};
let errorWindow = Date.now(),
  errors = 0;
const lastAlerts = new Map<string, number>();
export function operationalAlert(
  event: "api_errors" | "client_crash" | "worker_failure",
) {
  if (Date.now() - (lastAlerts.get(event) ?? 0) < 5 * 60000) return;
  lastAlerts.set(event, Date.now());
  const body = {
    event,
    severity: "error",
    service: "along-api",
    timestamp: new Date().toISOString(),
  };
  console.error(
    JSON.stringify({
      ...body,
      webhookConfigured: !!config.OPERATIONS_ALERT_URL,
    }),
  );
  if (config.OPERATIONS_ALERT_URL)
    void fetch(config.OPERATIONS_ALERT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    })
      .then((response) => {
        if (!response.ok) throw new Error();
      })
      .catch(() =>
        console.error(JSON.stringify({ event: "alert_delivery_failed" })),
      );
}
export const observeRequests: RequestHandler = (req, res, next) => {
  const requestId = crypto.randomUUID(),
    started = performance.now();
  res.set("X-Request-Id", requestId);
  res.once("finish", () => {
    const elapsed = performance.now() - started;
    metrics.requests++;
    const bucket =
      elapsed < 100
        ? 0
        : elapsed < 500
          ? 1
          : elapsed < 1000
            ? 2
            : elapsed < 5000
              ? 3
              : 4;
    metrics.latencyBuckets[bucket]!++;
    if (elapsed >= 1000) metrics.slowRequests++;
    if (res.statusCode >= 500) {
      metrics.errors5xx++;
      if (Date.now() - errorWindow > 60000) {
        errorWindow = Date.now();
        errors = 0;
      }
      if (++errors >= 5) operationalAlert("api_errors");
    }
    if (res.statusCode >= 500 || elapsed >= 1000)
      console.log(
        JSON.stringify({
          event: "http_request",
          requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(elapsed),
        }),
      );
    // Deliberately omit raw URLs, tokens, bodies, email/IP and message content.
  });
  next();
};
export const requestMetrics = () => ({
  ...metrics,
  latencyBucketBoundsMs: [100, 500, 1000, 5000, "infinity"],
  latencyBuckets: [...metrics.latencyBuckets],
});

export function diagnosticsRouter() {
  const router = Router();
  router.use(
    authenticate,
    rateLimit({ windowMs: 60000, limit: 5, keyGenerator: memberRateKey }),
  );
  router.post("/", async (req, res) => {
    const input = z
      .object({
        kind: z.enum(["render", "uncaught", "promise"]),
        platform: z.enum(["android", "ios", "web"]),
        version: z
          .string()
          .regex(/^\d{1,3}\.\d{1,3}\.\d{1,6}$/)
          .max(40),
        errorType: z.enum([
          "Error",
          "TypeError",
          "RangeError",
          "ReferenceError",
          "SyntaxError",
          "Unknown",
        ]),
      })
      .strict()
      .parse(req.body);
    await ClientDiagnostic.create(input);
    operationalAlert("client_crash");
    res.set("Cache-Control", "no-store").status(204).end();
  });
  return router;
}
