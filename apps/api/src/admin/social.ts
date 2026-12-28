import { Router } from "express";
import multer from "multer";
import mongoose from "mongoose";
import { z } from "zod";
import { Report, Message, User } from "../models.js";
import { officialAuthor } from "../official-account.js";
import { enqueuePush } from "../push.js";
import {
  ctaTargets,
  SocialMoment,
  MomentReaction,
  MomentView,
  PlanInvitation,
  SocialNotification,
  SocialSettings,
} from "../social-models.js";
import { audit, permit, fail, type AdminRequest } from "./security.js";
import { AuditLog } from "./models.js";
import {
  readMomentPhoto,
  removeMomentPhoto,
  storeMomentPhoto,
} from "../social-storage.js";
import { compressPhoto, MAX_MOMENT_PHOTO_BYTES } from "../compress-photo.js";
/** In-app notification plus push for every active member, in batches. */
async function notifyEveryone(momentId: string, authorId: string) {
  const cursor = User.find({
    _id: { $ne: authorId },
    status: "active",
    businessOnly: { $ne: true },
    adminRole: null,
  })
    .select("_id")
    .lean()
    .cursor({ batchSize: 500 });
  let batch: string[] = [];
  const flush = async () => {
    if (!batch.length) return;
    const ids = batch;
    batch = [];
    const off = new Set(
      (
        await SocialSettings.find({ user: { $in: ids }, notifications: false })
          .select("user")
          .lean()
      ).map((s) => String(s.user)),
    );
    const targets = ids.filter((id) => !off.has(id));
    await SocialNotification.bulkWrite(
      targets.map((user) => ({
        updateOne: {
          filter: { key: `moment:${momentId}:${user}` },
          update: {
            $setOnInsert: {
              actor: new mongoose.Types.ObjectId(authorId),
              recipient: new mongoose.Types.ObjectId(user),
              kind: "moment" as const,
              moment: new mongoose.Types.ObjectId(momentId),
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    for (const user of targets)
      await enqueuePush({
        key: `announcement:${momentId}`,
        user,
        actor: authorId,
        kind: "announcement",
        target: momentId,
      });
  };
  for await (const user of cursor) {
    batch.push(String(user._id));
    if (batch.length >= 500) await flush();
  }
  await flush();
}
const announcementPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 6, fields: 10, fieldSize: 4000 },
}).array("photo", 6);
const reason = z.string().trim().min(10).max(1500);
const reportId = (value: unknown) => {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value))
    throw fail(404, "Report not found.");
  return value;
};
export function socialAdminRouter() {
  const router = Router();
  router.get(
    "/announcements",
    permit("settings.manage"),
    async (_req, res) => {
      const rows = await SocialMoment.find({
        official: true,
        status: { $ne: "removed" },
      })
        .sort({ _id: -1 })
        .limit(50)
        .lean();
      const ids = rows.map((r) => r._id);
      const [views, reactions] = await Promise.all([
        MomentView.aggregate([
          { $match: { moment: { $in: ids } } },
          { $group: { _id: "$moment", count: { $sum: 1 } } },
        ]),
        MomentReaction.aggregate([
          { $match: { moment: { $in: ids } } },
          { $group: { _id: "$moment", count: { $sum: 1 } } },
        ]),
      ]);
      const count = (list: { _id: unknown; count: number }[], id: unknown) =>
        list.find((v) => String(v._id) === String(id))?.count ?? 0;
      const now = new Date();
      res.json({
        data: rows.map((r) => ({
          id: String(r._id),
          type: r.type,
          text: r.text,
          caption: r.caption,
          theme: r.theme,
          photos: r.type === "photo" ? Math.max(1, r.mediaCount ?? 1) : 0,
          cta: r.cta ? { label: r.cta.label, target: r.cta.target } : null,
          publishedAt: r.publishedAt,
          expiresAt: r.expiresAt,
          live: r.status === "active" && r.expiresAt > now,
          views: count(views, r._id),
          reactions: count(reactions, r._id),
        })),
      });
    },
  );
  router.get(
    "/announcements/:id/media/:index",
    permit("settings.manage"),
    async (req, res) => {
      const moment = await SocialMoment.findOne({
        _id: reportId(req.params.id),
        official: true,
      }).select("+media +extraMedia");
      const asset = [moment?.media, ...(moment?.extraMedia ?? [])][
        Number(req.params.index)
      ];
      if (!asset) throw fail(404, "Photo unavailable.");
      res.type("image/jpeg").send(await readMomentPhoto(asset));
    },
  );
  router.post(
    "/announcements",
    permit("settings.manage"),
    announcementPhotos,
    async (req: AdminRequest, res) => {
      const b = z
        .object({
          text: z.string().trim().max(600).default(""),
          caption: z.string().trim().max(500).default(""),
          theme: z.enum(["teal", "coral", "peach", "night"]).default("teal"),
          days: z.coerce.number().int().min(1).max(30).default(1),
          ctaTarget: z.enum(ctaTargets).optional(),
          ctaLabel: z.string().trim().min(2).max(30).optional(),
          notify: z.enum(["true", "false"]).default("false"),
        })
        .strict()
        .parse(req.body);
      if (!!b.ctaTarget !== !!b.ctaLabel)
        throw fail(400, "Choose a button destination and its label.");
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!files.length && !b.text)
        throw fail(400, "Write the announcement or add a photo.");
      const author = await officialAuthor();
      const stored: string[] = [];
      try {
        for (const file of files) {
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype))
            throw fail(400, "Choose JPEG, PNG or WebP images.");
          let bytes: Buffer;
          try {
            bytes = await compressPhoto(file.buffer, MAX_MOMENT_PHOTO_BYTES);
          } catch {
            throw fail(400, "A photo could not be processed. Choose another.");
          }
          stored.push(await storeMomentPhoto(bytes, String(author)));
        }
        const [media, ...extraMedia] = stored;
        const publishedAt = new Date();
        const session = await mongoose.startSession();
        let created: { _id: unknown } | undefined;
        try {
          await session.withTransaction(async () => {
            [created] = await SocialMoment.create(
              [
                {
                  author,
                  official: true,
                  type: files.length ? "photo" : "text",
                  text: b.text,
                  caption: files.length ? b.caption : "",
                  theme: b.theme,
                  audience: "all",
                  cta:
                    b.ctaTarget && b.ctaLabel
                      ? { label: b.ctaLabel, target: b.ctaTarget }
                      : undefined,
                  media,
                  extraMedia,
                  mediaCount: stored.length || undefined,
                  publishedAt,
                  expiresAt: new Date(+publishedAt + b.days * 86400000),
                },
              ],
              { session },
            );
            await AuditLog.create(
              [
                {
                  admin: req.admin!.id,
                  action: "social.announcement_published",
                  targetType: "SocialMoment",
                  targetId: String((created as { _id: unknown })._id),
                  reason:
                    b.notify === "true"
                      ? "Official Along announcement published; all members notified."
                      : "Official Along announcement published.",
                  outcome: "success",
                  requestId: req.requestId,
                },
              ],
              { session },
            );
          });
        } finally {
          await session.endSession();
        }
        res.status(201).json({ data: { id: String(created!._id) } });
        if (b.notify === "true")
          void notifyEveryone(String(created!._id), String(author)).catch(
            (error) => console.error("Announcement notification failed", error),
          );
      } catch (error) {
        for (const asset of stored) await removeMomentPhoto(asset).catch(() => {});
        throw error;
      }
    },
  );
  router.post(
    "/announcements/:id/remove",
    permit("settings.manage"),
    async (req: AdminRequest, res) => {
      const id = reportId(req.params.id);
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const updated = await SocialMoment.updateOne(
            { _id: id, official: true, status: { $ne: "removed" } },
            { $set: { status: "removed" } },
            { session },
          );
          if (!updated.matchedCount) throw fail(404, "Announcement not found.");
          await AuditLog.create(
            [
              {
                admin: req.admin!.id,
                action: "social.announcement_removed",
                targetType: "SocialMoment",
                targetId: id,
                reason: "Official Along announcement removed.",
                outcome: "success",
                requestId: req.requestId,
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      res.status(204).end();
    },
  );
  router.get("/analytics", permit("analytics.read"), async (_req, res) => {
    const since = new Date(Date.now() - 7 * 86400000);
    const [
      distribution,
      views,
      reactions,
      replies,
      plans,
      reports,
      removed,
      viewers,
    ] = await Promise.all([
      SocialMoment.aggregate([
        { $match: { publishedAt: { $gte: since } } },
        { $group: { _id: "$type", count: { $sum: 1 } } },
      ]),
      MomentView.countDocuments({ createdAt: { $gte: since } }),
      MomentReaction.countDocuments({ createdAt: { $gte: since } }),
      Message.countDocuments({
        socialMoment: { $exists: true },
        socialKind: "reply",
        createdAt: { $gte: since },
      }),
      PlanInvitation.countDocuments({
        status: "accepted",
        updatedAt: { $gte: since },
      }),
      Report.countDocuments({
        moment: { $exists: true },
        createdAt: { $gte: since },
      }),
      SocialMoment.countDocuments({
        status: "removed",
        updatedAt: { $gte: since },
      }),
      MomentView.distinct("user", {
        createdAt: { $gte: new Date(Date.now() - 86400000) },
      }),
    ]);
    res.json({
      data: {
        days: 7,
        distribution,
        views,
        reactions,
        replies,
        plans,
        reports,
        removed,
        dailyViewers: viewers.length,
      },
    });
  });
  router.get("/reports", permit("reports.review"), async (req, res) => {
    const { page } = z
      .object({ page: z.coerce.number().int().min(1).max(10000).default(1) })
      .parse(req.query);
    const filter = { moment: { $exists: true } };
    const [reports, total] = await Promise.all([
      Report.find(filter)
        .select("reason status severity target createdAt moment")
        .populate("target", "name status")
        .sort({ _id: -1 })
        .skip((page - 1) * 20)
        .limit(20)
        .lean(),
      Report.countDocuments(filter),
    ]);
    res.json({
      data: {
        items: reports.map((r) => ({
          id: String(r._id),
          reason: r.reason,
          status: r.status,
          severity: r.severity,
          target: r.target,
          createdAt: r.createdAt,
        })),
        total,
        page,
      },
    });
  });
  router.get(
    "/reports/:id",
    permit("reports.review"),
    async (req: AdminRequest, res) => {
      const report = await Report.findOne({
        _id: reportId(req.params.id),
        moment: { $exists: true },
      }).lean();
      if (!report) throw fail(404, "Report not found.");
      const reviewReason = reason.parse(req.query.reason);
      await audit(
        req,
        "social.report_content_viewed",
        "Report",
        String(report._id),
        reviewReason,
      );
      const moment = await SocialMoment.findById(report.moment).lean();
      res.json({
        data: {
          reportId: String(report._id),
          reason: report.reason,
          status: report.status,
          notes: report.notes,
          moment: moment
            ? {
                id: String(moment._id),
                type: moment.type,
                text: moment.text,
                caption: moment.caption,
                status: moment.status,
                publishedAt: moment.publishedAt,
                expiresAt: moment.expiresAt,
                hasPhoto: moment.type === "photo",
              }
            : null,
        },
      });
    },
  );
  router.get(
    "/reports/:id/media",
    permit("reports.review"),
    async (req: AdminRequest, res) => {
      const reviewReason = reason.parse(req.query.reason);
      const report = await Report.findOne({
        _id: reportId(req.params.id),
        moment: { $exists: true },
      });
      const moment = report
        ? await SocialMoment.findById(report.moment).select("+media")
        : null;
      if (!moment?.media) throw fail(404, "Reported media unavailable.");
      await audit(
        req,
        "social.report_media_viewed",
        "Report",
        String(report!._id),
        reviewReason,
      );
      res.type("image/jpeg").send(await readMomentPhoto(moment.media));
    },
  );
  router.post(
    "/reports/:id/moderate",
    permit("reports.review"),
    async (req: AdminRequest, res) => {
      const b = z
        .object({ action: z.enum(["remove", "dismiss", "escalate"]), reason })
        .strict()
        .parse(req.body);
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const report = await Report.findOne({
            _id: reportId(req.params.id),
            moment: { $exists: true },
          }).session(session);
          if (!report) throw fail(404, "Report not found.");
          if (b.action === "remove")
            await SocialMoment.updateOne(
              { _id: report.moment },
              { $set: { status: "removed" } },
              { session },
            );
          await Report.updateOne(
            { _id: report._id },
            {
              $set: {
                status:
                  b.action === "remove"
                    ? "action_taken"
                    : b.action === "dismiss"
                      ? "dismissed"
                      : "escalated",
                assignedTo: req.admin!.id,
              },
              $push: {
                notes: { text: b.reason, by: req.admin!.id, at: new Date() },
              },
            },
            { session },
          );
          await AuditLog.create(
            [
              {
                admin: req.admin!.id,
                action: `social.${b.action}`,
                targetType: "Report",
                targetId: String(report._id),
                reason: b.reason,
                outcome: "success",
                requestId: req.requestId,
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      res.status(204).end();
    },
  );
  return router;
}
