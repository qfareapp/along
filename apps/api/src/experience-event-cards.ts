import { Block, Profile } from "./models.js";
import { ExperienceBranch, ExperienceEvent, ExperienceMedia } from "./experience-models.js";

export async function experienceEventCards(userId: string, events: Awaited<ReturnType<typeof loadEvents>>) {
    const branches = await ExperienceBranch.find({ _id: { $in: events.map((event) => event.branchId) }, active: true }).select("name").lean();
    const names = new Map(branches.map((branch) => [String(branch._id), branch.name]));
    const media = await ExperienceMedia.find({ branchId: { $in: branches.map((branch) => branch._id) } }).select("branchId kind").sort({ createdAt: -1, _id: -1 }).lean();
    // Profile pictures of the first few members who joined, never including blocked members.
    const blocks = await Block.find({ $or: [{ user: userId }, { target: userId }] }).select("user target").lean();
    const hidden = new Set(blocks.map((block) => String(block.user) === userId ? String(block.target) : String(block.user)));
    const preview = new Map(events.map((event) => [String(event._id), event.attendees.filter((member) => !hidden.has(String(member))).slice(0, 12)]));
    const profiles = await Profile.find({ user: { $in: [...preview.values()].flat() } }).select("user photos").lean();
    const mainPhoto = new Map(profiles.map((profile) => [String(profile.user), profile.photos?.[0]]));
    const attendeePhotos = (eventId: string) => (preview.get(eventId) ?? []).map((member) => mainPhoto.get(String(member))).filter((photo): photo is string => !!photo).slice(0, 3);
    const items = events.filter((event) => names.has(String(event.branchId))).map((event) => ({ id: String(event._id), hasDiscussion: !!event.restaurantId && event.reviewStatus === "PUBLISHED", attendeePhotos: attendeePhotos(String(event._id)), title: event.title, description: event.description, locationLabel: event.locationLabel, sponsored: event.sponsored, discountLabel: event.discountLabel, groupMin: event.groupMin, groupMax: event.groupMax, startsAt: event.startsAt, endsAt: event.endsAt, capacity: event.capacity, attendeeCount: event.attendees.length, joined: event.attendees.some((attendee) => String(attendee) === userId), saved: (event.savedBy ?? []).some((member) => String(member) === userId), registrationOpen: event.startsAt > new Date(), branch: names.get(String(event.branchId)), media: media.filter((item) => String(item.branchId) === String(event.branchId) && (!event.restaurantId || event.mediaIds.some((mediaId) => String(mediaId) === String(item._id)))).map((item) => ({ id: String(item._id), kind: item.kind })) }));
    return items;
}

async function loadEvents() { return ExperienceEvent.find().select("+savedBy").lean(); }
