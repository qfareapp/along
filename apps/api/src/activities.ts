import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose, { type PipelineStage } from "mongoose";
import { z } from "zod";
import { authenticate, type AuthedRequest } from "./auth.js";
import {
  Activity,
  ActivityInterest,
  ActivitySave,
  Category,
  Conversation,
  Match,
  Block,
  Profile,
  ProfilePhoto,
  User,
} from "./models.js";
import { compatibleProfiles } from "./discovery.js";
import { fail, requireReady, vibeCategories } from "./onboarding.js";
import { requireVerifiedIdentity } from "./identity-required.js";
import { ensureMatch, pairKey } from "./chat.js";
import { addAcceptedGroupMember } from "./plan-group-service.js";
import { enqueuePush } from "./push.js";
import { config } from "./config.js";
import { socialScope } from "./social.js";
import { planAudienceVisibility } from "./plan-audience.js";
import { venueCoordinates } from "./venue-coordinates.js";
import { communityAccess, communityPlanFilter } from "./community-service.js";
import {
  ensureCommunityEventGroup,
  requestCommunityPlan,
} from "./community-plans.js";
import { Community } from "./community-models.js";
import {
  communityNotice,
  announceCommunityPlan,
} from "./community-notifications.js";

async function privatePlansFor(userId: string) {
  const scope = await socialScope(userId);
  return {
    visibility: "private",
    participants: {
      $all: [new mongoose.Types.ObjectId(userId)],
      $elemMatch: {
        $in: scope.connections.map(
          (value) => new mongoose.Types.ObjectId(value),
        ),
      },
    },
    status: { $ne: "deleted" },
  };
}

export const liveActivityFilter = (now = new Date()) => ({
  visibility: { $ne: "private" },
  status: "active",
  ownerState: { $nin: ["paused", "successful", "closed", "expired"] },
  $or: [
    { endsAt: { $gt: now } },
    { endsAt: null, startsAt: { $gt: now } },
    { recurring: true, endsAt: null },
  ],
});
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const objectId = (id: unknown) => {
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id))
    throw fail(404, "Plan unavailable.");
  return new mongoose.Types.ObjectId(id);
};

// Explicit plan audiences govern participation independently of dating preferences.
// Plans without an audience retain their legacy discovery/location rules.
export async function activityScope(userId: string) {
  const { viewer, filter, mutualFilter } = await compatibleProfiles(userId);
  const coordinates = viewer.approximateLocation?.coordinates;
  const radius = viewer.preferences?.maxDistanceKm;
  const location =
    radius != null && coordinates
      ? {
          approximateLocation: {
            $geoWithin: { $centerSphere: [coordinates, radius / 6378.1] },
          },
        }
      : { city: viewer.city };
  const missingLocation = radius != null && coordinates?.length !== 2;
  const profiles = missingLocation
    ? []
    : await Profile.find({ ...filter, ...location })
        .select("user onboarding.vibes approximateLocation")
        .lean();
  const mutualCreators = missingLocation
    ? []
    : await Profile.find({ ...mutualFilter, ...location }).distinct("user");
  const categories = await Category.find({
    active: true,
    $or: [{ cities: { $size: 0 } }, { cities: viewer.city }],
  })
    .sort({ displayOrder: 1, name: 1 })
    .lean();
  const creators = [new mongoose.Types.ObjectId(userId), ...filter.user.$in];
  return {
    viewer,
    profiles,
    mutualCreators,
    categories,
    filter: {
      ...liveActivityFilter(),
      creator: { $in: creators },
      category: { $in: categories.map((c) => c.slug) },
      // Discover plans carry no dating-preference filter. Only the plan's own
      // explicit audience (age, gender, distance) applies.
      $and: [await planAudienceVisibility(userId)],
    },
  };
}

export async function visibleActivity(
  userId: string,
  id: unknown,
  includeOwnPast = false,
) {
  const communityPlan = await Activity.findOne({
    _id: objectId(id),
    community: { $ne: null },
  }).lean();
  if (communityPlan) {
    const owner = await User.exists({
      _id: communityPlan.creator,
      status: "active",
      adminRole: null,
    });
    if (!owner) throw fail(404, "Plan unavailable.");
    if (
      String(communityPlan.creator) === userId &&
      includeOwnPast &&
      communityPlan.status !== "deleted"
    )
      return communityPlan;
    await communityAccess(userId, String(communityPlan.community), false);
    const participated =
      includeOwnPast &&
      !!(await ActivityInterest.exists({
        activity: communityPlan._id,
        user: userId,
        status: { $in: ["accepted", "pending", "waitlisted"] },
      }));
    const filter = await communityPlanFilter(userId, participated);
    const activity = await Activity.findOne({
      $and: [filter, { _id: communityPlan._id }],
    }).lean();
    if (!activity) throw fail(404, "Plan unavailable.");
    return activity;
  }
  const scope = await activityScope(userId);
  const privateFilter = await privatePlansFor(userId);
  const activity = await Activity.findOne({
    ...(includeOwnPast
      ? {
          $or: [
            scope.filter,
            privateFilter,
            {
              creator: new mongoose.Types.ObjectId(userId),
              status: { $ne: "deleted" },
            },
          ],
        }
      : {
          $or: [scope.filter, { ...privateFilter, status: "active" }],
        }),
    _id: objectId(id),
  }).lean();
  if (!activity) throw fail(404, "Plan unavailable.");
  return activity;
}

export async function serializePlans(
  rows: Record<string, any>[],
  userId: string,
  detail = false,
) {
  const creators = rows.map((a) => a.creator),
    ids = rows.map((a) => a._id);
  const [users, profiles, saves, interests, communities] = await Promise.all([
    User.find({ _id: { $in: creators }, status: "active", adminRole: null })
      .select("name identityVerified +birthDate")
      .lean(),
    Profile.find({ user: { $in: creators } })
      .select("user photos occupation")
      .lean(),
    ActivitySave.find({ user: userId, activity: { $in: ids } }).lean(),
    ActivityInterest.find({ user: userId, activity: { $in: ids } }).lean(),
    Community.find({ _id: { $in: rows.map((a) => a.community).filter(Boolean) } })
      .select("name")
      .lean(),
  ]);
  // Private agreements reuse the participants' existing direct chat. The
  // creator is also a participant, so resolve the other person for either role.
  const privatePair = (row: Record<string, any>) => {
    if (
      row.visibility !== "private" ||
      !row.participants?.some((p: unknown) => String(p) === userId)
    )
      return null;
    const other = row.participants.find((p: unknown) => String(p) !== userId);
    return other ? pairKey(userId, String(other)) : null;
  };
  const privatePairs = rows
    .map(privatePair)
    .filter((key): key is string => !!key);
  const privateMatches = privatePairs.length
    ? await Match.find({ pairKey: { $in: privatePairs }, active: true })
        .select("pairKey")
        .lean()
    : [];
  const privateChats = privateMatches.length
    ? await Conversation.find({
        match: { $in: privateMatches.map((m) => m._id) },
      })
        .select("match")
        .lean()
    : [];
  const chatByMatch = new Map(
    privateChats.map((chat) => [String(chat.match), String(chat._id)]),
  );
  const privateChatByPair = new Map(
    privateMatches.map((match) => [
      match.pairKey,
      chatByMatch.get(String(match._id)),
    ]),
  );
  // Main photos of the first few accepted members of public group plans, so
  // cards can show who is going. Blocked members are never shown.
  const sharedGroups = rows.filter(
    (a) => a.activityType === "group" && a.visibility !== "private",
  );
  const joinedByPlan = new Map<string, string[]>();
  if (sharedGroups.length) {
    const blocks = await Block.find({
      $or: [{ user: userId }, { target: userId }],
    })
      .select("user target")
      .lean();
    const hidden = new Set(
      blocks.map((b) =>
        String(b.user) === userId ? String(b.target) : String(b.user),
      ),
    );
    for (const a of sharedGroups)
      joinedByPlan.set(
        String(a._id),
        (a.participants ?? [])
          .map(String)
          .filter((id: string) => id !== String(a.creator) && !hidden.has(id))
          .slice(0, detail ? 100 : 6),
      );
  }
  const joinedIds = [...new Set([...joinedByPlan.values()].flat())];
  const joinedProfiles = joinedIds.length
    ? await Profile.find({ user: { $in: joinedIds } })
        .select("user photos")
        .lean()
    : [];
  const joinedUsers = new Map(
    (joinedIds.length
      ? await User.find({ _id: { $in: joinedIds }, status: "active" })
          .select("name identityVerified")
          .lean()
      : []
    ).map((u) => [String(u._id), u]),
  );
  const joinedActive = new Set(joinedUsers.keys());
  const joinedPhoto = new Map(
    joinedProfiles.map((p) => [String(p.user), p.photos?.[0] ?? null]),
  );
  const photoIds = profiles
    .flatMap((p) => p.photos)
    .filter((id) => mongoose.isObjectIdOrHexString(id));
  const photos = await ProfilePhoto.find({
    _id: { $in: photoIds },
    owner: { $in: creators },
  })
    .select("owner")
    .lean();
  const photoOwners = new Map(
    photos.map((p) => [String(p._id), String(p.owner)]),
  );
  const byUser = new Map(users.map((u) => [String(u._id), u]));
  const communityNames = new Map(communities.map((community) => [String(community._id), community.name]));
  const byProfile = new Map(profiles.map((p) => [String(p.user), p]));
  const saved = new Set(saves.map((s) => String(s.activity)));
  const requested = new Map(interests.map((i) => [String(i.activity), i]));
  const today = new Date();
  return rows.flatMap((a) => {
    const u = byUser.get(String(a.creator)),
      p = byProfile.get(String(a.creator));
    if (!u) return [];
    const interest = requested.get(String(a._id));
    const age = u.birthDate
      ? today.getUTCFullYear() -
        u.birthDate.getUTCFullYear() -
        (today.getUTCMonth() < u.birthDate.getUTCMonth() ||
        (today.getUTCMonth() === u.birthDate.getUTCMonth() &&
          today.getUTCDate() < u.birthDate.getUTCDate())
          ? 1
          : 0)
      : null;
    const capacity = a.activityType === "group" ? (a.capacity ?? null) : 1;
    const placesLeft =
      capacity == null
        ? null
        : Math.max(0, capacity - (a.participants?.length ?? 0));
    return [
      {
        _id: String(a._id),
        title: a.title,
        category: a.category,
        audience: a.audience ?? null,
        privatePlan: a.visibility === "private",
        ownerState: a.ownerState ?? "live",
        publicationStatus: a.status ?? "active",
        zone: a.zone,
        hasVenue: !!a.venuePlaceId,
        hasCommuteOrigin: !!a.commuteOriginPlaceId,
        highlight: a.highlight || (a.description ?? "").slice(0, 120),
        ...(detail
          ? {
              description: a.description,
              budget: a.budget,
              recurring: a.recurring,
              categoryDetails: a.categoryDetails,
            }
          : {}),
        startsAt: a.startsAt,
        endsAt: a.endsAt ?? null,
        schedule: a.schedule ?? null,
        type: a.type,
        activityType: a.activityType ?? "one_on_one",
        communityId: a.community ? String(a.community) : null,
        communityName: a.community ? (communityNames.get(String(a.community)) ?? null) : null,
        participationPolicy: a.participationPolicy ?? "approval",
        capacity,
        placesLeft,
        ...(joinedByPlan.has(String(a._id))
          ? {
              joinedCount: a.participants?.length ?? 0,
              joinedPhotos: (joinedByPlan.get(String(a._id)) ?? [])
                .filter((id) => joinedActive.has(id) && joinedPhoto.get(id))
                .map((id) => joinedPhoto.get(id) as string)
                .slice(0, 3),
              ...(detail
                ? {
                    members: (joinedByPlan.get(String(a._id)) ?? [])
                      .filter((id) => joinedActive.has(id))
                      .map((id) => ({
                        id,
                        name: joinedUsers.get(id)!.name,
                        photoId: joinedPhoto.get(id) ?? null,
                        verified: !!joinedUsers.get(id)!.identityVerified,
                        own: id === userId,
                      })),
                  }
                : {}),
            }
          : {}),
        availability: placesLeft === 0 ? "full" : "open",
        expired:
          a.ownerState === "expired" ||
          !(
            (a.endsAt ? new Date(a.endsAt) > today :
              (a.recurring || (a.startsAt && new Date(a.startsAt) > today)))
          ),
        saved: saved.has(String(a._id)),
        interested: !!interest,
        interestStatus: interest?.status ?? (interest ? "pending" : null),
        conversationId:
          a.visibility === "private"
            ? (privateChatByPair.get(privatePair(a) ?? "") ?? null)
            : interest?.conversation
              ? String(interest.conversation)
              : null,
        isOwner: String(a.creator) === userId,
        creator: {
          _id: String(u._id),
          name: u.name,
          age,
          identityVerified: u.identityVerified,
          occupation: p?.occupation ?? "",
          photoId:
            p?.photos.find((id) => photoOwners.get(id) === String(u._id)) ??
            null,
        },
      },
    ];
  });
}

/** Reuse plan visibility and serialization for the mixed Social feed. */
export async function socialPlanCards(
  userId: string,
  authors: string[],
  before: string | undefined,
  limit: number,
) {
  const scope = await activityScope(userId);
  const rows = await Activity.find({
    $and: [
      scope.filter,
      {
        creator: {
          $in: authors.map((author) => new mongoose.Types.ObjectId(author)),
        },
      },
      ...(before
        ? [{ _id: { $lt: new mongoose.Types.ObjectId(before) } }]
        : []),
    ],
  })
    .sort({ _id: -1 })
    .limit(limit)
    .lean();
  return serializePlans(rows, userId, true);
}

export async function acceptActivityInterest(
  ownerId: string,
  interestId: unknown,
) {
  const interest = await ActivityInterest.findById(objectId(interestId));
  if (!interest) throw fail(404, "Request unavailable.");
  await requireVerifiedIdentity(ownerId);
  await requireVerifiedIdentity(String(interest.user));
  const activity = await visibleActivity(ownerId, String(interest.activity));
  if (activity.experienceEvent) throw fail(409, "Use the event hangout controls to manage this request.");
  if (activity.community) {
    await communityAccess(ownerId, String(activity.community), false);
    await communityAccess(String(interest.user), String(activity.community));
  }
  if (String(activity.creator) !== ownerId)
    throw fail(404, "Request unavailable.");
  // Both sides must still be permitted to view and interact with each other.
  await visibleActivity(String(interest.user), String(activity._id));
  const me = await User.findById(ownerId).select("restrictions").lean();
  if (me?.restrictions?.messaging)
    throw fail(403, "Messaging is restricted. Contact support to appeal.");
  if (["declined", "cancelled"].includes(interest.status))
    throw fail(409, "This request was declined.");
  const capacity =
    activity.activityType === "group" ? (activity.capacity ?? 100) : 1;
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      if (activity.community) {
        await communityAccess(
          String(interest.user),
          String(activity.community),
          true,
          session,
        );
        await Community.updateOne(
          { _id: activity.community },
          { $inc: { revision: 1 } },
          { session },
        );
      }
      const current = await ActivityInterest.findById(interest._id).session(
        session,
      );
      if (!current || ["declined", "cancelled"].includes(current.status))
        throw fail(409, "This request was declined.");
      const reserved = await Activity.findOneAndUpdate(
        {
          _id: activity._id,
          ...liveActivityFilter(),
          $and: [
            {
              $or: [
                { participants: interest.user },
                {
                  $expr: {
                    $lt: [
                      { $size: { $ifNull: ["$participants", []] } },
                      capacity,
                    ],
                  },
                },
              ],
            },
          ],
        },
        { $addToSet: { participants: interest.user }, $inc: { groupChatRevision: 1 } },
        { new: true, session },
      );
      if (!reserved) throw fail(409, "Activity Full");
      const conversation = activity.community
        ? undefined
        : await ensureMatch(
            ownerId,
            String(interest.user),
            String(activity._id),
            session,
          );
      if (!conversation && !activity.community)
        throw fail(404, "Conversation unavailable.");
      await ActivityInterest.updateOne(
        { _id: interest._id },
        {
          $set: {
            status: "accepted",
            ...(conversation ? { conversation } : {}),
            readAt: new Date(),
          },
        },
        { session },
      );
      if (activity.activityType === "group")
        await addAcceptedGroupMember(
          activity._id,
          String(interest.user),
          ownerId,
          session,
        );
      if (activity.community)
        await ensureCommunityEventGroup(activity._id, ownerId, session);
      if (activity.community)
        await communityNotice(
          activity.community,
          String(interest.user),
          ownerId,
          `Your request for ${activity.title} was approved. Open the event chat to coordinate.`,
          `plan-approved:${interest._id}`,
          session,
        );
      if (!activity.community)
        await enqueuePush(
          {
            key: `interest:${interest._id}:accepted`,
            user: String(interest.user),
            actor: ownerId,
          },
          session,
        );
      return conversation;
    });
  } finally {
    await session.endSession();
  }
}

export function activitiesRouter() {
  const router = Router();
  router.use(authenticate, requireReady);
  const placesLimit = rateLimit({ windowMs: 60000, limit: 30, keyGenerator: (req) => (req as AuthedRequest).userId!, message: { error: { message: "Please wait before searching again." } } });
  router.get("/venues/autocomplete", placesLimit, async (req: AuthedRequest, res) => {
    const input = z.object({ q: z.string().trim().min(3).max(100), session: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/) }).strict().parse(req.query);
    if (!config.GOOGLE_PLACES_API_KEY) throw fail(503, "Venue search is not configured yet.");
    let response: Response;
    try {
      response = await fetch("https://places.googleapis.com/v1/places:autocomplete", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": config.GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text" }, body: JSON.stringify({ input: input.q, sessionToken: input.session }), signal: AbortSignal.timeout(5000) });
    } catch { throw fail(503, "Venue search is temporarily unavailable."); }
    if (!response.ok) throw fail(503, "Venue search is temporarily unavailable.");
    const result = await response.json() as { suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string } } }[] };
    res.set("Cache-Control", "private, no-store");
    res.json({ data: (result.suggestions ?? []).flatMap(s => s.placePrediction?.placeId && s.placePrediction.text?.text ? [{ id: s.placePrediction.placeId, description: s.placePrediction.text.text }] : []).slice(0, 5) });
  });
  router.post("/venues/confirm", placesLimit, async (req: AuthedRequest, res) => {
    const input = z.object({ placeId: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/), session: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/) }).strict().parse(req.body);
    if (!config.GOOGLE_PLACES_API_KEY) throw fail(503, "Venue search is not configured yet.");
    let response: Response;
    try {
      response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(input.placeId)}?sessionToken=${encodeURIComponent(input.session)}`, { headers: { "X-Goog-Api-Key": config.GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "id,displayName" }, signal: AbortSignal.timeout(5000) });
    } catch { throw fail(503, "Could not confirm this venue. Please try again."); }
    if (!response.ok) throw fail(503, "Could not confirm this venue. Please try again.");
    const place = await response.json() as { id?: string; displayName?: { text?: string } };
    if (place.id !== input.placeId) throw fail(400, "Could not confirm this venue.");
    res.set("Cache-Control", "private, no-store");
    res.json({ data: { id: place.id, name: place.displayName?.text ?? "Selected venue" } });
  });
  router.get(["/:id/venue", "/:id/commute-origin"], placesLimit, async (req: AuthedRequest, res) => {
    const plan = await visibleActivity(req.userId!, req.params.id, true);
    const placeId = req.path.endsWith("/commute-origin") && plan.category === "commute" ? plan.commuteOriginPlaceId : req.path.endsWith("/venue") ? plan.venuePlaceId : undefined;
    if (!placeId) throw fail(404, "This plan has no selected location.");
    if (!config.GOOGLE_PLACES_API_KEY) throw fail(503, "Venue details are unavailable.");
    let response: Response;
    try {
      response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, { headers: { "X-Goog-Api-Key": config.GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "displayName,formattedAddress,attributions" }, signal: AbortSignal.timeout(5000) });
    } catch { throw fail(503, "Venue details are temporarily unavailable."); }
    if (!response.ok) throw fail(503, "Venue details are temporarily unavailable.");
    const place = await response.json() as { displayName?: { text?: string }; formattedAddress?: string; attributions?: { provider?: string; providerUri?: string }[] };
    res.set("Cache-Control", "private, no-store");
    res.json({ data: { name: place.displayName?.text ?? "Selected venue", address: place.formattedAddress ?? "", attributions: place.attributions ?? [] } });
  });
  router.get("/:id/edit", async (req: AuthedRequest, res) => {
    const plan = await Activity.findOne({ _id: objectId(req.params.id), creator: req.userId, status: { $ne: "deleted" } }).lean();
    if (!plan || plan.visibility === "private") throw fail(404, "Plan not found.");
    res.set("Cache-Control", "private, no-store");
    res.json({ data: {
      id: String(plan._id), title: plan.title, description: plan.description, type: plan.type,
      category: plan.category, categoryDetails: plan.categoryDetails ?? null,
      startsAt: plan.startsAt, endsAt: plan.endsAt ?? null, schedule: plan.schedule ?? null,
      venuePlaceId: plan.venuePlaceId ?? null, commuteOriginPlaceId: plan.commuteOriginPlaceId ?? null,
      zone: plan.zone, budget: plan.budget ?? "Decide together", audience: plan.audience ?? null,
      approximateLocation: plan.approximateLocation ?? null, activityType: plan.activityType,
      capacity: plan.capacity ?? null, recurring: plan.recurring, community: !!plan.community,
      participationPolicy: plan.participationPolicy ?? "approval"
    } });
  });
  router.get("/:id/map", placesLimit, async (req: AuthedRequest, res) => {
    const plan = await visibleActivity(req.userId!, req.params.id, true);
    if (!plan.venuePlaceId) throw fail(404, "This plan has no selected location.");
    const destinationId = plan.venuePlaceId;
    const originId = plan.category === "commute" ? plan.commuteOriginPlaceId : undefined;
    const [destination, origin] = await Promise.all([
      venueCoordinates(destinationId),
      originId ? venueCoordinates(originId) : Promise.resolve(null),
    ]);
    if (!destination || (originId && !origin)) throw fail(503, "Map location is temporarily unavailable.");
    const point = (p: { latitude: number; longitude: number }) => `${p.latitude},${p.longitude}`;
    const destinationText = point(destination);
    const nav = new URL("https://www.google.com/maps/dir/");
    nav.searchParams.set("api", "1");
    nav.searchParams.set("destination", destinationText);
    nav.searchParams.set("destination_place_id", destinationId);
    if (origin && originId) {
      nav.searchParams.set("origin", point(origin));
      nav.searchParams.set("origin_place_id", originId);
    }
    const staticKey = config.GOOGLE_MAPS_STATIC_API_KEY ?? config.GOOGLE_PLACES_API_KEY;
    let preview: string | null = null;
    if (staticKey) {
      const url = new URL("https://maps.googleapis.com/maps/api/staticmap");
      url.searchParams.set("size", "640x320");
      url.searchParams.set("scale", "2");
      url.searchParams.set("markers", `color:red|label:${origin ? "B" : "P"}|${destinationText}`);
      if (origin) url.searchParams.append("markers", `color:0x19585b|label:A|${point(origin)}`);
      url.searchParams.set("key", staticKey);
      try {
        const image = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (image.ok && (image.headers.get("content-type") ?? "").startsWith("image/")) {
          const bytes = Buffer.from(await image.arrayBuffer());
          if (bytes.length <= 2_000_000) preview = `data:image/png;base64,${bytes.toString("base64")}`;
        }
      } catch { /* Navigation remains available if the preview cannot load. */ }
    }
    res.set("Cache-Control", "private, no-store");
    res.json({ data: { preview, mapsUrl: nav.toString(), hasOrigin: !!origin } });
  });
  router.get("/categories", async (req: AuthedRequest, res) => {
    const { filter, categories } = await activityScope(req.userId!);
    const counts = await Activity.aggregate([
      { $match: filter },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);
    const bySlug = new Map(counts.map((c) => [c._id, c.count]));
    const past = await Activity.aggregate([
      {
        $match: {
          status: "active",
          creator: new mongoose.Types.ObjectId(req.userId),
          category: filter.category,
          $nor: filter.$or,
        },
      },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);
    const pastBySlug = new Map(past.map((c) => [c._id, c.count]));
    const managed = await Activity.aggregate([
      {
        $match: {
          creator: new mongoose.Types.ObjectId(req.userId),
          category: filter.category,
          status: { $ne: "deleted" },
          $or: [
            { status: "paused" },
            {
              ownerState: {
                $in: ["paused", "successful", "closed", "expired"],
              },
            },
            { $nor: filter.$or },
          ],
        },
      },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);
    const managedBySlug = new Map(managed.map((c) => [c._id, c.count]));
    const q = z
      .string()
      .max(100)
      .optional()
      .parse(req.query.q)
      ?.trim()
      .toLowerCase();
    res.json({
      data: categories
        .filter(
          (c) =>
            !q ||
            `${c.name} ${c.description ?? ""} ${c.slug}`
              .toLowerCase()
              .includes(q),
        )
        .map((c) => ({
          ...c,
          liveCount: bySlug.get(c.slug) ?? 0,
          ownPastCount: pastBySlug.get(c.slug) ?? 0,
          ownManagedCount: managedBySlug.get(c.slug) ?? 0,
        })),
    });
  });
  router.get("/browse", async (req: AuthedRequest, res) => {
    const query = z
      .object({
        category: z.string().max(50).optional(),
        q: z.string().max(100).optional(),
        sort: z
          .enum(["recommended", "soon", "nearest", "newest"])
          .default("soon"),
        when: z
          .enum(["any", "today", "tomorrow", "weekend", "month"])
          .default("any"),
        kind: z.enum(["any", "one_on_one", "group"]).default("any"),
        nearby: z.enum(["true", "false"]).default("false"),
        saved: z.enum(["true", "false"]).default("false"),
        owner: z.enum(["true", "false"]).default("false"),
        offset: z.coerce.number().int().min(0).max(100000).default(0),
        limit: z.coerce.number().int().min(1).max(30).default(20),
        timezoneOffset: z.coerce
          .number()
          .int()
          .min(-840)
          .max(840)
          .default(-330),
      })
      .parse(req.query);
    const scope = await activityScope(req.userId!);
    const clauses: Record<string, any>[] = [
      query.owner === "true"
        ? {
            status: { $ne: "deleted" },
            $or: [
              { creator: new mongoose.Types.ObjectId(req.userId) },
              {
                ...(await privatePlansFor(req.userId!)),
              },
            ],
          }
        : scope.filter,
    ];
    if (query.category) clauses.push({ category: query.category });
    if (query.kind !== "any")
      clauses.push(
        query.kind === "group"
          ? { activityType: "group" }
          : { activityType: { $ne: "group" } },
      );
    if (query.saved === "true")
      clauses.push({
        _id: {
          $in: await ActivitySave.find({ user: req.userId }).distinct(
            "activity",
          ),
        },
      });
    if (query.q?.trim()) {
      const regex = { $regex: escaped(query.q.trim()), $options: "i" };
      const matchedCategories = scope.categories
        .filter((c) =>
          new RegExp(escaped(query.q!.trim()), "i").test(`${c.name} ${c.slug}`),
        )
        .map((c) => c.slug);
      clauses.push({
        $or: [
          { title: regex },
          { description: regex },
          { highlight: regex },
          { zone: regex },
          { category: { $in: matchedCategories } },
        ],
      });
    }
    if (query.when !== "any") {
      const shift = query.timezoneOffset * 60000,
        local = new Date(Date.now() - shift);
      const start =
        Date.UTC(
          local.getUTCFullYear(),
          local.getUTCMonth(),
          local.getUTCDate(),
        ) + shift;
      const day = local.getUTCDay();
      // Days from today to the first day of the range, in the member's time zone.
      const ahead = {
        today: 0,
        tomorrow: 1,
        weekend: day === 0 ? -1 : 6 - day,
        month: 0,
      }[query.when];
      const from = start + ahead * 86400000;
      // "This month" runs from today to the end of the calendar month.
      const to =
        query.when === "month"
          ? Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) + shift
          : from + (query.when === "weekend" ? 2 : 1) * 86400000;
      clauses.push({
        $or: [
          { startsAt: { $gte: new Date(from), $lt: new Date(to) } },
          { startsAt: { $lt: new Date(to) }, endsAt: { $gt: new Date(from) } },
          {
            recurring: true,
            startsAt: { $lt: new Date(to) },
            $or: [{ endsAt: null }, { endsAt: { $gt: new Date(from) } }],
          },
        ],
      });
    }
    const pipeline: PipelineStage[] = [];
    const coords = scope.viewer.approximateLocation?.coordinates;
    if (query.sort === "nearest" || query.nearby === "true") {
      if (coords?.length !== 2)
        throw fail(
          400,
          "Save your approximate location in Dating Preferences to use Nearby.",
        );
      // Geo ranking uses organizer approximate areas already used by discovery, never public coordinates.
      const distances = await Profile.aggregate([
        {
          $geoNear: {
            near: {
              type: "Point",
              coordinates: [coords[0], coords[1]] as [number, number],
            },
            distanceField: "distance",
            spherical: true,
            maxDistance: (scope.viewer.preferences?.maxDistanceKm ?? 25) * 1000,
            query: { user: { $in: scope.filter.creator.$in } },
          },
        },
        { $project: { user: 1, distance: 1 } },
      ]);
      clauses.push({ creator: { $in: distances.map((d) => d.user) } });
      pipeline.push({
        $addFields: {
          distanceRank: {
            $indexOfArray: [distances.map((d) => d.user), "$creator"],
          },
        },
      });
    }
    pipeline.unshift({ $match: { $and: clauses } });
    // In Your plans, expired and closed plans sink below the active ones.
    if (query.owner === "true") {
      const now = new Date();
      pipeline.push({
        $addFields: {
          pastRank: {
            $cond: [
              {
                $or: [
                  { $in: ["$ownerState", ["expired", "closed"]] },
                  {
                    $not: [
                      {
                        $or: [
                          { $gte: ["$startsAt", now] },
                          { $gt: ["$endsAt", now] },
                          {
                            $and: [
                              { $eq: ["$recurring", true] },
                              { $eq: [{ $ifNull: ["$endsAt", null] }, null] },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
      });
    }
    if (query.sort === "recommended") {
      const vibes = new Set(scope.viewer.onboarding?.vibes ?? []);
      const preferred = scope.profiles
        .filter((p) => p.onboarding?.vibes?.some((v) => vibes.has(v)))
        .map((p) => p.user);
      const preferredCategories = [...vibes].flatMap(
        (vibe) => vibeCategories[vibe] ?? [],
      );
      pipeline.push({
        $addFields: {
          relevance: {
            $add: [
              { $cond: [{ $in: ["$creator", scope.mutualCreators] }, 3, 0] },
              { $cond: [{ $in: ["$creator", preferred] }, 1, 0] },
              { $cond: [{ $in: ["$category", preferredCategories] }, 1, 0] },
            ],
          },
        },
      });
    }
    const sort: Record<string, 1 | -1> = {
      ...(query.owner === "true" ? { pastRank: 1 } : {}),
      ...(query.sort === "newest"
        ? { _id: -1 }
        : query.sort === "nearest"
          ? { distanceRank: 1, startsAt: 1, _id: 1 }
          : query.sort === "recommended"
            ? { relevance: -1, startsAt: 1, _id: 1 }
            : { startsAt: 1, _id: 1 }),
    };
    pipeline.push({
      $facet: {
        rows: [
          { $sort: sort },
          { $skip: query.offset },
          { $limit: query.limit },
          {
            $project: {
              title: 1,
              audience: 1,
              visibility: 1,
              ownerState: 1,
              status: 1,
              category: 1,
              zone: 1,
              startsAt: 1,
              endsAt: 1,
              schedule: 1,
              creator: 1,
              type: 1,
              activityType: 1,
              capacity: 1,
              participants: 1,
              recurring: 1,
              highlight: {
                $cond: [
                  { $gt: [{ $strLenCP: { $ifNull: ["$highlight", ""] } }, 0] },
                  "$highlight",
                  { $substrCP: ["$description", 0, 120] },
                ],
              },
            },
          },
        ],
        total: [{ $count: "value" }],
      },
    });
    const [result] = await Activity.aggregate(pipeline);
    const total = result.total[0]?.value ?? 0;
    res.json({
      data: {
        items: await serializePlans(result.rows, req.userId!),
        total,
        nextOffset:
          query.offset + query.limit < total
            ? query.offset + query.limit
            : null,
      },
    });
  });
  // The owner's past-date plans they have not extended, closed or let expire yet.
  router.get("/expiring", async (req: AuthedRequest, res) => {
    const data = await Activity.find({
      creator: new mongoose.Types.ObjectId(req.userId),
      visibility: { $ne: "private" },
      status: { $ne: "deleted" },
      ownerState: { $nin: ["successful", "closed", "expired"] },
      $nor: liveActivityFilter().$or,
    })
      .sort({ startsAt: 1 })
      .limit(10)
      .select("title category startsAt endsAt schedule")
      .lean();
    res.json({ data });
  });
  router.get("/:id", async (req: AuthedRequest, res) => {
    const activity = await visibleActivity(req.userId!, req.params.id, true);
    res.json({
      data: (await serializePlans([activity], req.userId!, true))[0],
    });
  });
  router.patch("/:id/state", async (req: AuthedRequest, res) => {
    const { state } = z
      .object({
        state: z.enum(["live", "paused", "successful", "closed", "expired"]),
      })
      .strict()
      .parse(req.body);
    const activity = await Activity.findOne({
      _id: objectId(req.params.id),
      creator: req.userId,
      status: { $ne: "deleted" },
    });
    if (!activity) throw fail(404, "Plan unavailable.");
    if (state === "live") {
      const owner = await User.findById(req.userId)
        .select("restrictions emailVerified")
        .lean();
      if (owner?.restrictions?.posting)
        throw fail(403, "Posting is restricted. Contact support to appeal.");
      if (config.EMAIL_VERIFICATION_REQUIRED && !owner?.emailVerified)
        throw fail(403, "Verify your email before going live.");
      if (activity.status !== "active")
        throw fail(
          409,
          "This plan is under review or paused by moderation. It cannot go live yet.",
        );
      const scope = await activityScope(req.userId!);
      const category = scope.categories.find(
        (cat) => cat.slug === activity.category,
      );
      if (!category || !category.allowedTypes.includes(activity.type))
        throw fail(
          409,
          "This category is not currently available for this plan.",
        );
      const live = liveActivityFilter();
      const update = async (session?: mongoose.ClientSession) => {
        if (activity.community) {
          const { community } = await communityAccess(
            req.userId!,
            String(activity.community),
            true,
            session,
          );
          await Community.updateOne(
            { _id: community._id },
            { $inc: { revision: 1 } },
            { session },
          );
          const count = await Activity.countDocuments({
            _id: { $ne: activity._id },
            community: community._id,
            creator: req.userId,
            status: { $in: ["active", "paused"] },
            ownerState: { $in: ["live", "paused"] },
            startsAt: { $gt: new Date() },
          }).session(session ?? null);
          if (count >= community.maxActivePlans)
            throw fail(
              409,
              "Close another community plan before reopening this one.",
            );
        }
        return Activity.findOneAndUpdate(
          {
            _id: activity._id,
            creator: req.userId,
            status: "active",
            $or: live.$or,
          },
          { $set: { ownerState: state } },
          { new: true, runValidators: true, session },
        );
      };
      const data = activity.community
        ? await mongoose.connection.transaction(update)
        : await update();
      if (!data)
        throw fail(
          409,
          "Reschedule this plan to a future date before going live.",
        );
      return res.json({ data: { ownerState: data.ownerState } });
    }
    const data = await Activity.findOneAndUpdate(
      {
        _id: activity._id,
        creator: req.userId,
        status: { $ne: "deleted" },
        // Only plans whose dates have passed can be marked expired.
        ...(state === "expired" ? { $nor: liveActivityFilter().$or } : {}),
      },
      { $set: { ownerState: state } },
      { new: true, runValidators: true },
    );
    if (!data) throw fail(404, "Plan unavailable.");
    if (activity.community && ["closed", "paused"].includes(state))
      await announceCommunityPlan(
        activity._id,
        req.userId!,
        `${activity.title} has been ${state === "closed" ? "cancelled" : "paused"} by the organiser.`,
        `plan-state:${activity._id}:${state}:${data.updatedAt.getTime()}`,
      );
    res.json({ data: { ownerState: data.ownerState } });
  });
  router.post("/:id/interests", async (req: AuthedRequest, res) => {
    await requireVerifiedIdentity(req.userId!);
    const activity = await visibleActivity(req.userId!, req.params.id);
    if (activity.experienceEvent) throw fail(409, "Use the event hangout controls to request to join.");
    if (activity.community) {
      res
        .status(201)
        .json({ data: await requestCommunityPlan(req.userId!, req.params.id) });
      return;
    }
    if (String(activity.creator) === req.userId)
      throw fail(404, "Plan not available.");
    const existing = await ActivityInterest.findOne({
      activity: activity._id,
      user: req.userId,
    });
    if (existing) {
      res.status(201).json({ data: existing });
      return;
    }
    const capacity =
      activity.activityType === "group" ? (activity.capacity ?? 100) : 1;
    if ((activity.participants?.length ?? 0) >= capacity)
      throw fail(409, "Activity Full");
    const interest = await ActivityInterest.findOneAndUpdate(
      { activity: activity._id, user: req.userId },
      {
        $setOnInsert: {
          activity: activity._id,
          user: req.userId,
          status: "pending",
        },
      },
      { upsert: true, new: true },
    );
    if (interest)
      await enqueuePush({
        key: `interest:${interest._id}:pending`,
        user: String(activity.creator),
        actor: req.userId!,
      });
    res.status(201).json({ data: interest });
  });
  router.post("/:id/save", async (req: AuthedRequest, res) => {
    const activity = await visibleActivity(req.userId!, req.params.id);
    await ActivitySave.updateOne(
      { user: req.userId, activity: activity._id },
      { $setOnInsert: { user: req.userId, activity: activity._id } },
      { upsert: true },
    );
    res.status(204).end();
  });
  router.delete("/:id/save", async (req: AuthedRequest, res) => {
    await ActivitySave.deleteOne({
      user: req.userId,
      activity: objectId(req.params.id),
    });
    res.status(204).end();
  });
  router.post(
    "/:id/interests/:interestId/decline",
    async (req: AuthedRequest, res) => {
      const activity = await visibleActivity(req.userId!, req.params.id);
      if (String(activity.creator) !== req.userId)
        throw fail(404, "Request unavailable.");
      const interest = await ActivityInterest.findOneAndUpdate(
        {
          _id: objectId(req.params.interestId),
          activity: activity._id,
          status: { $in: ["pending", null] },
        },
        { $set: { status: "declined", readAt: new Date() } },
      );
      if (!interest) throw fail(409, "Request already handled.");
      if (activity.community)
        await communityNotice(
          activity.community,
          String(interest.user),
          req.userId!,
          `Your request for ${activity.title} wasn't accepted this time.`,
          `interest:${interest._id}:declined`,
        );
      else
        await enqueuePush({
          key: `interest:${interest._id}:declined`,
          user: String(interest.user),
          actor: req.userId!,
        });
      res.status(204).end();
    },
  );
  return router;
}
