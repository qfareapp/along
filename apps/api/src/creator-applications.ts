import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { MarketingApplication } from "./admin/marketing-models.js";

export const CREATOR_TERMS_VERSION = "creator-application-2026-12";
const categories = ["Lifestyle", "Food", "Travel", "Fashion", "Entertainment", "Comedy", "Photography", "Dating and relationships", "College and student lifestyle", "Bengali content", "Other"] as const;
export const creatorApplicationInput = z.object({
  name: z.string().trim().min(1).max(100),
  instagram: z.string().trim().transform(v => v.replace(/^@/, "").toLowerCase()).pipe(z.string().regex(/^[a-z0-9._]{1,30}$/)),
  email: z.email().max(254).transform(v => v.toLowerCase()),
  city: z.string().trim().min(1).max(100), category: z.enum(categories),
  message: z.string().trim().max(2000).default(""),
  termsVersion: z.literal(CREATOR_TERMS_VERSION), termsAccepted: z.literal(true),
}).strict();
export function creatorApplicationsRouter() {
  const router = Router();
  router.post("/", rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    const { termsAccepted: _accepted, ...body } = creatorApplicationInput.parse(req.body);
    try {
      await MarketingApplication.create({ ...body, termsAcceptedAt: new Date() });
      res.status(201).json({ data: { submitted: true } });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) { res.status(409).json({ error: { message: "An application for this Instagram account is already awaiting review." } }); return; }
      throw error;
    }
  });
  return router;
}
