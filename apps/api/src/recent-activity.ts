import { Activity, ActivityInterest, Category } from "./models.js";
import { planAudienceVisibility } from "./plan-audience.js";
import { recentMomentsFor } from "./social.js";

type Brief = {
  id: string;
  title: string;
  category: string;
  zone: string;
  startsAt: Date;
};
const brief = (a: {
  _id: unknown;
  title: string;
  category: string;
  zone: string;
  startsAt: Date;
}): Brief => ({
  id: String(a._id),
  title: a.title,
  category: a.category,
  zone: a.zone,
  startsAt: a.startsAt,
});
/**
 * What a member did in the last 24 hours that the viewer may see: Moments
 * they are allowed to open, plans they created and public group plans they
 * joined. Private plans never appear.
 */
export async function recentActivityFor(viewerId: string, memberId: string) {
  const since = new Date(Date.now() - 86400000);
  const visible = {
    $and: [await planAudienceVisibility(viewerId)],
    visibility: { $ne: "private" },
    status: "active",
    startsAt: { $gte: new Date() },
    category: { $in: await Category.find({ active: true }).distinct("slug") },
  };
  const [moments, created, joins] = await Promise.all([
    recentMomentsFor(viewerId, memberId).catch(() => []),
    Activity.find({ ...visible, creator: memberId, createdAt: { $gte: since } })
      .sort({ createdAt: -1 })
      .limit(6)
      .select("title category zone startsAt createdAt")
      .lean(),
    ActivityInterest.find({
      user: memberId,
      status: "accepted",
      updatedAt: { $gte: since },
    })
      .sort({ updatedAt: -1 })
      .limit(12)
      .select("activity updatedAt")
      .lean(),
  ]);
  const createdIds = new Set(created.map((a) => String(a._id)));
  const joinedPlans = joins.length
    ? await Activity.find({
        ...visible,
        _id: { $in: joins.map((j) => j.activity) },
        activityType: "group",
        creator: { $ne: memberId },
      })
        .select("title category zone startsAt")
        .lean()
    : [];
  const items = [
    ...moments.map((moment) => ({
      kind: "moment" as const,
      id: `moment-${moment.id}`,
      at: moment.publishedAt,
      moment,
    })),
    ...created.map((a) => ({
      kind: "plan_created" as const,
      id: `created-${a._id}`,
      at: a.createdAt,
      plan: brief(a),
    })),
    ...joins.flatMap((j) => {
      const plan = joinedPlans.find(
        (a) => String(a._id) === String(j.activity),
      );
      return plan && !createdIds.has(String(plan._id))
        ? [
            {
              kind: "plan_joined" as const,
              id: `joined-${plan._id}`,
              at: j.updatedAt,
              plan: brief(plan),
            },
          ]
        : [];
    }),
  ];
  return items.sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 12);
}
