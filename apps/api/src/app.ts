import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { MulterError } from "multer";
import { config } from "./config.js";
import { experienceRedemptionRouter } from "./experience-redemption-router.js";
import { observeRequests, diagnosticsRouter } from "./observability.js";
import { runtimeStatus } from "./runtime-status.js";
import { appRateLimits } from "./rate-limits.js";
import { requireVerifiedIdentity } from "./identity-required.js";
import { adminRouter } from "./admin/router.js";
import { creatorApplicationsRouter } from "./creator-applications.js";
import { marketingRedirectRouter } from "./marketing-redirect.js";
import { discoveryRouter } from "./discovery.js";
import { chatRouter, pairKey } from "./chat.js";
import { notificationsRouter } from "./notifications.js";
import { socialRouter } from "./social.js";
import { playRouter } from "./play.js";
import { planGroupsRouter } from "./plan-groups.js";
import { vibeChecksRouter } from "./vibe-checks.js";
import { pushDevicesRouter, PushDevice } from "./push.js";
import { preparePlanAudience } from "./plan-audience.js";
import { activitiesRouter, activityScope } from "./activities.js";
import {
  onboardingRouter,
  requireReady,
  completion,
  discoveryUserIds,
} from "./onboarding.js";
import {
  authenticate,
  tokens,
  rotateTokens,
  revokeSession,
  type AuthedRequest,
} from "./auth.js";
import {
  Activity,
  Block,
  Category,
  Match,
  Profile,
  ProfilePhoto,
  RefreshSession,
  Report,
  User,
} from "./models.js";
import { VibeCheck } from "./vibe-check-models.js";
import { airportRouter } from "./airports.js";
import { eraseAccount } from "./account-deletion.js";
import { safetyRouter } from "./safety.js";
import { publicPoliciesRouter } from "./public-policies.js";
import { passwordRecoveryRouter } from "./password-recovery.js";
import { emailLoginRouter } from "./email-login.js";
import { restaurantPartnerRouter } from "./restaurant-partner-router.js";
import { EmailLoginChallenge } from "./email-login-models.js";
import { policyVersion } from "../../../packages/policies/index.js";
import { communitiesRouter } from "./communities.js";
import { communityAccess, communityEvents } from "./community-service.js";
import { Community } from "./community-models.js";
import { announceCommunityPlan } from "./community-notifications.js";
import {
  activityInput,
  checkPlanDetails,
  credentials,
  profileInput,
  registration,
} from "./validation.js";

const fail = (status: number, message: string) =>
  Object.assign(new Error(message), { status });
const ageOn = (birth: Date, today = new Date()) => {
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  if (
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() &&
      today.getUTCDate() < birth.getUTCDate())
  )
    age--;
  return age;
};
const validId = (value: unknown) => {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value))
    throw fail(400, "Invalid resource ID.");
  return value;
};

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(observeRequests);
  if (config.TRUST_PROXY_HOPS > 0)
    app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use("/api/v1/creator-applications", cors({ origin: ["https://stayalong.in", "https://www.stayalong.in"] }));
  app.use(
    cors({
      origin: [
        ...config.CORS_ORIGINS.split(",").map((v) => v.trim()),
        new URL(config.ADMIN_ORIGIN).origin,
      ],
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "32kb" }));
  app.use(marketingRedirectRouter());
  app.use(...appRateLimits());
  app.use(publicPoliciesRouter());
  // Published versions are set independently after each store release is available.
  app.get("/api/v1/app-release", (_req, res) => {
    const publishedVersion = (value: string | undefined) =>
      value && /^\d+(?:\.\d+){1,3}$/.test(value) && value.length <= 40 ? value : null;
    res.set("Cache-Control", "no-store").json({
      android: publishedVersion(process.env.ANDROID_PUBLISHED_VERSION),
      ios: publishedVersion(process.env.IOS_PUBLISHED_VERSION),
    });
  });
  app.get("/health", (_req, res) =>
    res.json({ status: "ok", service: "along-api" }),
  );
  app.get("/ready", (_req, res) => {
    const ready =
      mongoose.connection.readyState === 1 &&
      runtimeStatus.initialization !== "initializing";
    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "unavailable",
      database: ready ? "connected" : "disconnected",
    });
  });
  app.use("/api/v1", (_req, res, next) => {
    if (
      mongoose.connection.readyState !== 1 ||
      runtimeStatus.initialization === "initializing"
    ) {
      res.status(503).json({
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: "Connect MongoDB before using the API.",
        },
      });
      return;
    }
    next();
  });
  app.use("/api/v1/creator-applications", creatorApplicationsRouter());
  const authLimit = rateLimit({ windowMs: 15 * 60000, limit: 20 });
  app.use("/api/v1/admin", adminRouter());
  app.use("/api/v1/business", restaurantPartnerRouter());
  app.use("/api/v1/auth/password", passwordRecoveryRouter());
  app.use(
    "/api/v1/auth/otp",
    async (_req, _res, next) => {
      try {
        await EmailLoginChallenge.init();
        next();
      } catch (error) {
        next(error);
      }
    },
    emailLoginRouter(),
  );
  app.use("/api/v1/diagnostics", diagnosticsRouter());
  app.use("/api/v1", safetyRouter());
  app.use("/api/v1/discovery", discoveryRouter());
  app.use("/api/v1/airports", airportRouter());
  app.use("/api/v1/conversations", chatRouter());
  app.use("/api/v1/notifications", notificationsRouter());
  app.use("/api/v1/social", socialRouter());
  app.use("/api/v1/communities", communitiesRouter());
  app.use("/api/v1/games", playRouter());
  app.use("/api/v1/plan-groups", planGroupsRouter());
  app.use("/api/v1/vibe-checks", vibeChecksRouter());
  app.use("/api/v1/push-devices", pushDevicesRouter());
  app.use("/api/v1/activities", activitiesRouter());
  app.use("/api/v1/experience-redemptions", experienceRedemptionRouter());
  const onboarding = onboardingRouter();
  app.use("/api/v1", (req, res, next) => {
    if (
      /^\/(onboarding(?:\/|$)|profile\/(completion|eligibility|dating-preferences|activate-discovery|optional|photos|photo-match)(?:\/|$)|auth\/contact(?:\/|$))/.test(
        req.path,
      )
    )
      onboarding(req, res, next);
    else next();
  });
  app.post("/api/v1/auth/register", authLimit, async (req, res) => {
    const body = registration.parse(req.body);
    if (!config.JWT_SECRET)
      throw fail(503, "Authentication is not configured.");
    const passwordHash = await bcrypt.hash(body.password, 12);
    const data = await mongoose.connection.transaction(async (session) => {
      const [user] = await User.create(
        [
          {
            email: body.email,
            passwordHash,
            name: body.name,
            birthDate: body.birthDate,
          },
        ],
        { session },
      );
      await Profile.create(
        [
          {
            user: user!._id,
            ...(body.acceptTerms
              ? {
                  consents: {
                    termsAt: new Date(),
                    guidelinesAt: new Date(),
                    version: policyVersion,
                  },
                }
              : {}),
          },
        ],
        { session },
      );
      return {
        ...(await tokens(String(user!._id), session)),
        user: { id: user!._id, name: user!.name, emailVerified: false },
      };
    });
    res.status(201).json({ data });
  });
  app.post("/api/v1/auth/login", authLimit, async (req, res) => {
    const body = credentials.parse(req.body);
    const user = await User.findOne({
      email: body.email,
      status: "active",
      adminRole: null,
    }).select("+passwordHash");
    const fallback =
      "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxbzIhq75YQds5lzR2yVw0qcD1m";
    const ok = await bcrypt.compare(
      body.password,
      user?.passwordHash ?? fallback,
    );
    if (!user || !ok) throw fail(401, "Email or password is incorrect.");
    res.json({
      data: {
        ...(await tokens(String(user._id))),
        user: {
          id: user._id,
          name: user.name,
          emailVerified: user.emailVerified,
        },
      },
    });
  });
  app.post("/api/v1/auth/refresh", authLimit, async (req, res) => {
    const { refreshToken } = z
      .object({ refreshToken: z.string().min(40).max(200) })
      .parse(req.body);
    res.json({ data: await rotateTokens(refreshToken) });
  });
  app.post("/api/v1/auth/logout", async (req, res) => {
    const { refreshToken } = z
      .object({ refreshToken: z.string().max(200) })
      .parse(req.body);
    await revokeSession(
      refreshToken,
      req.headers.authorization?.replace(/^Bearer /, ""),
    );
    res.status(204).end();
  });
  app.get("/api/v1/categories", async (_req, res) =>
    res.json({
      data: await Category.find({ active: true })
        .select(
          "slug name icon description displayOrder cities riskLevel allowedTypes",
        )
        .sort({ displayOrder: 1, name: 1 })
        .lean(),
    }),
  );
  app.get("/api/v1/users/me", authenticate, async (req: AuthedRequest, res) => {
    const found = await User.findById(req.userId)
      .select(
        "name email emailVerified identityVerified status restrictions createdAt +birthDate",
      )
      .lean();
    const { birthDate, ...user } = found ?? {};
    const profile = await Profile.findOne({ user: req.userId }).lean();
    res.json({
      data: {
        user: found
          ? {
              ...user,
              photoMatched:
                !!profile?.photoMatchedId &&
                profile.photoMatchedId === profile.photos?.[0],
              age: birthDate ? ageOn(birthDate) : null,
            }
          : null,
        profile,
        completion: await completion(req.userId!),
      },
    });
  });
  // Password-confirmed permanent deletion with transactional data cleanup.
  app.delete(
    "/api/v1/users/me",
    authLimit,
    authenticate,
    async (req: AuthedRequest, res) => {
      const { password } = z
        .object({ password: z.string().min(1).max(200) })
        .parse(req.body);
      const user = await User.findOne({
        _id: req.userId,
        status: "active",
        adminRole: null,
      }).select("+passwordHash");
      if (!user) throw fail(404, "Account unavailable.");
      // 400, not 401: a wrong password must not look like an expired session.
      if (!(await bcrypt.compare(password, user.passwordHash)))
        throw fail(400, "Password is incorrect.");
      await eraseAccount(String(user._id));
      res.status(204).end();
    },
  );
  app.patch(
    "/api/v1/profiles/me",
    authenticate,
    async (req: AuthedRequest, res) => {
      res.json({
        data: await Profile.findOneAndUpdate(
          { user: req.userId },
          { $set: profileInput.parse(req.body) },
          { new: true, runValidators: true },
        ),
      });
    },
  );
  app.get(
    "/api/v1/activities",
    authenticate,
    requireReady,
    async (req: AuthedRequest, res) => {
      const query = z
        .object({
          category: z.string().max(50).optional(),
          cursor: z.string().optional(),
          q: z.string().max(100).optional(),
        })
        .parse(req.query);
      const scope = await activityScope(req.userId!);
      const filter: Record<string, unknown> = { ...scope.filter };
      if (query.category)
        filter.category = {
          $in: scope.categories
            .filter((c) => c.slug === query.category)
            .map((c) => c.slug),
        };
      if (query.cursor) filter._id = { $lt: validId(query.cursor) };
      if (query.q)
        filter.title = {
          $regex: query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        };
      const data = await Activity.find(filter)
        .select("-approximateLocation -participants")
        .sort({ _id: -1 })
        .limit(21)
        .populate("creator", "name")
        .lean();
      const more = data.length > 20;
      if (more) data.pop();
      res.json({ data, nextCursor: more ? String(data.at(-1)!._id) : null });
    },
  );
  app.post(
    "/api/v1/activities",
    authenticate,
    requireReady,
    async (req: AuthedRequest, res) => {
      await requireVerifiedIdentity(req.userId!);
      const user = await User.findById(req.userId);
      if (user?.restrictions?.posting)
        throw fail(403, "Posting is restricted. Contact support to appeal.");
      if (config.EMAIL_VERIFICATION_REQUIRED && !user?.emailVerified)
        throw fail(403, "Verify your email before publishing.");
      const input = activityInput.parse(req.body);
      const audience = await preparePlanAudience(input.audience, req.userId!, input.venuePlaceId);
      checkPlanDetails(input.category, input.categoryDetails);
      if (input.endsAt && new Date(input.endsAt) <= new Date(input.startsAt))
        throw fail(400, "End time must be after the start time.");
      const category = await Category.findOne({
        slug: input.category,
        active: true,
      });
      if (!category) throw fail(400, "Choose an enabled category.");
      if (!category.allowedTypes.includes(input.type))
        throw fail(
          400,
          "This post type is not enabled for the selected category.",
        );
      if (category.cities.length) {
        const profile = await Profile.findOne({ user: req.userId }).select(
          "city",
        );
        if (!profile?.city || !category.cities.includes(profile.city))
          throw fail(
            400,
            "This category is not available in your profile city.",
          );
      }
      const create = async (session?: mongoose.ClientSession) => {
        if (input.communityId) {
          const { community } = await communityAccess(
            req.userId!,
            input.communityId,
            true,
            session,
          );
          if (input.activityType !== "group" || !input.capacity)
            throw fail(
              400,
              "Community plans must be group plans with a capacity.",
            );
          if (input.recurring)
            throw fail(400, "Choose a specific date for this community plan.");
          if (!input.clientId) throw fail(400, "A submission ID is required.");
          const old = await Activity.findOne({
            creator: req.userId,
            communityRequestKey: input.clientId,
          }).session(session ?? null);
          if (old) return old;
          await Community.updateOne(
            { _id: community._id },
            { $inc: { revision: 1 } },
            { session },
          );
          const count = await Activity.countDocuments({
            community: community._id,
            creator: req.userId,
            status: { $in: ["active", "paused"] },
            ownerState: { $in: ["live", "paused"] },
            startsAt: { $gt: new Date() },
          }).session(session ?? null);
          if (count >= community.maxActivePlans)
            throw fail(
              409,
              `You can have ${community.maxActivePlans} active plans in this community. Close an existing plan first.`,
            );
        }
        const [activity] = await Activity.create(
          [
            {
              ...input,
              ...audience,
              ...(input.communityId
                ? {
                    community: input.communityId,
                    communityRequestKey: input.clientId,
                  }
                : {}),
              creator: req.userId,
              status: category.moderationRequired ? "paused" : "active",
            },
          ],
          { session },
        );
        return activity;
      };
      const data = input.communityId
        ? await mongoose.connection.transaction(create)
        : await create();
      if (data.community)
        communityEvents.emit("changed", String(data.community));
      res.status(201).json({ data });
    },
  );
  app.patch(
    "/api/v1/activities/:id",
    authenticate,
    requireReady,
    async (req: AuthedRequest, res) => {
      const input = activityInput
        .partial()
        .extend({ status: z.enum(["active", "paused"]).optional() })
        .parse(req.body);
      const owner = await User.findById(req.userId);
      if (owner?.restrictions?.posting)
        throw fail(403, "Posting is restricted. Contact support to appeal.");
      const existing = await Activity.findOne({
        _id: validId(req.params.id),
        creator: req.userId,
        status: { $ne: "deleted" },
      });
      if (!existing) throw fail(404, "Plan not found.");
      if (input.communityId || input.clientId)
        throw fail(
          400,
          "A plan's community and submission ID cannot be changed.",
        );
      if (existing.community) {
        await communityAccess(req.userId!, String(existing.community));
        if (input.activityType === "one_on_one" || input.recurring)
          throw fail(400, "Community plans must remain dated group plans.");
      }
      if (existing.audience?.distanceSource === "venue" && input.venuePlaceId && !input.audience) throw fail(400, "Include the audience settings when changing the venue.");
      const audienceInput = input.audience && input.audience.distanceSource === undefined && existing.audience?.distanceSource === "venue"
        ? { ...input.audience, distanceSource: "venue" as const }
        : input.audience;
      const audience = await preparePlanAudience(audienceInput, req.userId!, input.venuePlaceId ?? existing.venuePlaceId);
      if (existing.visibility === "private")
        throw fail(
          409,
          "This private plan was agreed together. Send a new private invitation to propose different details.",
        );
      if (input.status === "active" && existing.status !== "active")
        throw fail(
          409,
          "This plan needs moderation approval before it can go live.",
        );
      if (
        input.categoryDetails !== undefined ||
        (input.category && input.category !== existing.category)
      )
        checkPlanDetails(
          input.category ?? existing.category,
          input.categoryDetails ?? existing.categoryDetails,
        );
      const endsAt =
        input.endsAt !== undefined ? input.endsAt : existing.endsAt;
      if (
        endsAt &&
        new Date(endsAt) <= new Date(input.startsAt ?? existing.startsAt)
      )
        throw fail(400, "End time must be after the start time.");
      if (input.capacity && input.capacity < existing.participants.length)
        throw fail(
          400,
          "Capacity cannot be below the number of accepted participants.",
        );
      if (
        input.activityType === "one_on_one" &&
        existing.participants.length > 1
      )
        throw fail(
          400,
          "A plan with multiple accepted participants must remain a group plan.",
        );
      const category = await Category.findOne({
        slug: input.category ?? existing.category,
        active: true,
      });
      if (
        !category ||
        !category.allowedTypes.includes(input.type ?? existing.type)
      )
        throw fail(400, "Choose an enabled category and post type.");
      if (category.moderationRequired) input.status = "paused";
      if (
        input.category &&
        !(await Category.exists({ slug: input.category, active: true }))
      )
        throw fail(400, "Choose an enabled category.");
      const save = async (session?: mongoose.ClientSession) => {
        if (
          existing.community &&
          input.startsAt &&
          ["expired", "closed", "paused"].includes(existing.ownerState)
        ) {
          const { community } = await communityAccess(
            req.userId!,
            String(existing.community),
            true,
            session,
          );
          await Community.updateOne(
            { _id: community._id },
            { $inc: { revision: 1 } },
            { session },
          );
          const count = await Activity.countDocuments({
            _id: { $ne: existing._id },
            community: community._id,
            creator: req.userId,
            status: { $in: ["active", "paused"] },
            ownerState: { $in: ["live", "paused"] },
            startsAt: { $gt: new Date() },
          }).session(session ?? null);
          if (count >= community.maxActivePlans)
            throw fail(
              409,
              "Close another community plan before rescheduling this one.",
            );
        }
        return Activity.findOneAndUpdate(
          {
            _id: validId(req.params.id),
            creator: req.userId,
            status: { $ne: "deleted" },
          },
          {
            $set: {
              ...input,
              ...audience,
              // Rescheduling a stopped or expired plan reopens it if moderation permits.
              ...(input.startsAt &&
              (existing.ownerState === "expired" ||
                existing.ownerState === "closed" ||
                existing.ownerState === "paused")
                ? { ownerState: "live" }
                : {}),
            },
          },
          { new: true, runValidators: true, session },
        );
      };
      const data = existing.community
        ? await mongoose.connection.transaction(save)
        : await save();
      if (!data) throw fail(404, "Plan not found.");
      if (existing.community && (input.startsAt || input.endsAt || input.zone))
        await announceCommunityPlan(
          data._id,
          req.userId!,
          `The time or meeting details for ${data.title} changed. Please review the plan.`,
          `plan-change:${data._id}:${data.updatedAt.getTime()}`,
        );
      res.json({ data });
    },
  );
  app.delete(
    "/api/v1/activities/:id",
    authenticate,
    async (req: AuthedRequest, res) => {
      const data = await Activity.findOneAndUpdate(
        { _id: validId(req.params.id), creator: req.userId },
        { status: "deleted" },
      );
      if (!data) throw fail(404, "Plan not found.");
      if (data.community)
        await announceCommunityPlan(
          data._id,
          req.userId!,
          `${data.title} has been cancelled by the organiser.`,
          `plan-deleted:${data._id}`,
        );
      res.status(204).end();
    },
  );
  app.use((_req, res) =>
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Endpoint not found." } }),
  );
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof MulterError) {
      res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        error: {
          code: "INVALID_PHOTO",
          message:
            err.code === "LIMIT_FILE_SIZE"
              ? "Choose a photo up to 5 MB."
              : "Send one photo at a time using the photo field.",
        },
      });
      return;
    }
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Check the submitted fields.",
          issues: err.issues,
        },
      });
      return;
    }
    if (err.code === 11000) {
      res.status(409).json({
        error: { code: "CONFLICT", message: "This record already exists." },
      });
      return;
    }
    const status = err.status ?? 500;
    if (status === 500) console.error("API request failed:", err.name);
    res.status(status).json({
      error: {
        code:
          status === 500 ? "INTERNAL_ERROR" : (err.apiCode ?? "REQUEST_FAILED"),
        message:
          status === 500 ? "Something went wrong. Try again." : err.message,
      },
    });
  };
  app.use(errors);
  return app;
}
