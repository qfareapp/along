import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { Button, Field, Header, Notice, Screen, text } from "../components/ui";
import { colors as c } from "../theme";
import { useCategories } from "../services/categories";
import { useRefreshPlans, type PlanAudience } from "../services/plans";
import { CategoryPlanFields } from "./CategoryPlanFields";
import DateTimeField from "../components/DateTimeField";
import VenuePicker from "../components/VenuePicker";
import { DistancePreference, distanceKm, distanceRange, validDistance, type DistanceChoice } from "../components/DistancePreference";
import { localDate } from "../components/dateTime";
import { validatePlanDetails, type PlanDetails } from "../../../../packages/plan-details/index.js";

type EditData = {
  id: string; title: string; description: string; type: "need" | "offer" | "together";
  category: string; categoryDetails: PlanDetails | null; startsAt: string; endsAt: string | null;
  schedule: { dateMode: "exact" | "range"; timeMode: "exact" | "range" } | null;
  venuePlaceId: string | null; commuteOriginPlaceId: string | null; zone: string; budget: string;
  audience: PlanAudience | null; approximateLocation: { coordinates: number[] } | null;
  activityType: "one_on_one" | "group"; capacity: number | null; recurring: boolean;
  community: boolean; participationPolicy: "open" | "approval";
};
const time = (date: Date) => `${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export default function EditPlan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ["edit-plan", id], queryFn: () => api<EditData>(`/activities/${id}/edit`), enabled: !!id, staleTime: 0, gcTime: 0, retry: false });
  return <Screen width="reading"><Header title="Edit plan" back />{query.isPending ? <ActivityIndicator color={c.teal} /> : query.error || !query.data ? <Notice>Could not open this plan for editing. Only the owner can edit it.</Notice> : <Editor key={query.data.id} initial={query.data} />}</Screen>;
}
function Editor({ initial }: { initial: EditData }) {
  const client = useQueryClient(), refresh = useRefreshPlans();
  const categoryList = useCategories().categories;
  const [title, setTitle] = useState(initial.title), [description, setDescription] = useState(initial.description), [budget, setBudget] = useState(initial.budget);
  const [type, setType] = useState(initial.type), [category, setCategory] = useState(initial.category);
  const [details, setDetails] = useState<PlanDetails>(initial.categoryDetails ?? {}), [errors, setErrors] = useState<Record<string,string>>({});
  const [detailsChanged, setDetailsChanged] = useState(false);
  const [venueId, setVenueId] = useState(initial.venuePlaceId ?? undefined), [venueName, setVenueName] = useState(initial.venuePlaceId ? "Selected venue" : "");
  const [originId, setOriginId] = useState(initial.commuteOriginPlaceId ?? undefined), [originName, setOriginName] = useState(initial.commuteOriginPlaceId ? "Selected starting point" : "");
  const [date, setDate] = useState(localDate(new Date(initial.startsAt))), [startTime, setStartTime] = useState(time(new Date(initial.startsAt)));
  const [endDate, setEndDate] = useState(initial.endsAt ? localDate(new Date(initial.endsAt)) : ""), [endTime, setEndTime] = useState(initial.endsAt ? time(new Date(initial.endsAt)) : "");
  const [minAge, setMinAge] = useState(String(initial.audience?.minAge ?? 18)), [maxAge, setMaxAge] = useState(String(initial.audience?.maxAge ?? 120));
  const [gender, setGender] = useState<"male"|"female"|"both">(initial.audience?.gender ?? "both");
  const [source, setSource] = useState<"user"|"venue">(initial.audience?.distanceSource ?? "user");
  const [distance, setDistance] = useState<DistanceChoice>({ range: initial.audience?.maxDistanceKm != null ? distanceRange(initial.audience.maxDistanceKm, initial.audience.distanceUnit) : "", unit: initial.audience?.distanceUnit ?? "km", ...(initial.approximateLocation?.coordinates?.length === 2 ? { location: { longitude: initial.approximateLocation.coordinates[0], latitude: initial.approximateLocation.coordinates[1] } } : {}) });
  const [audienceChanged, setAudienceChanged] = useState(false);
  const [activityType, setActivityType] = useState(initial.activityType), [capacity, setCapacity] = useState(String(initial.capacity ?? 4));
  const [policy, setPolicy] = useState(initial.participationPolicy);
  const [recurring, setRecurring] = useState(initial.recurring);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const chip = (label: string, selected: boolean, action: () => void) => <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected }} onPress={action} style={{ padding: 10, borderRadius: 12, backgroundColor: selected ? c.teal : c.soft }}><Text style={{ color: selected ? c.white : c.teal, fontWeight: "700" }}>{label}</Text></Pressable>;
  const tags = (children: React.ReactNode) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>{children}</View>;
  async function save() {
    setError("");
    if (title.trim().length < 5 || description.trim().length < 15) return setError("Enter a title of at least 5 characters and a description of at least 15 characters.");
    const effectiveDetails = category === "commute" && originId && venueId
      ? { ...details, source: "See starting point below", destination: "See office destination below" }
      : details;
    const shouldValidateDetails = !!initial.categoryDetails || detailsChanged || (category === "commute" && !!originId && !!venueId);
    const problems = shouldValidateDetails ? validatePlanDetails(category, effectiveDetails) : {};
    setErrors(problems);
    if (Object.keys(problems).length) return setError("Complete the category details before saving.");
    if ((initial.venuePlaceId || venueName.trim()) && !venueId) return setError("Select a venue from the suggestions.");
    if (category === "commute" && (originId || initial.commuteOriginPlaceId || originName.trim()) && (!originId || !venueId)) return setError("Select both the starting point and office destination from the suggestions.");
    if (initial.commuteOriginPlaceId && category === "commute" && !originId) return setError("Select a starting point from the suggestions.");
    const min = Number(minAge), max = Number(maxAge);
    if (audienceChanged && (!Number.isInteger(min) || !Number.isInteger(max) || min < 18 || max > 120 || min > max)) return setError("Choose a valid age range between 18 and 120.");
    if (audienceChanged && !validDistance(source === "venue" ? { ...distance, location: { latitude: 0, longitude: 0 } } : distance)) return setError("Choose a valid distance and location.");
    if (audienceChanged && source === "venue" && distanceKm(distance) !== null && !venueId) return setError("Select a venue to use venue distance.");
    const startChanged = date !== localDate(new Date(initial.startsAt)) || startTime !== time(new Date(initial.startsAt));
    const endChanged = endDate !== (initial.endsAt ? localDate(new Date(initial.endsAt)) : "") || endTime !== (initial.endsAt ? time(new Date(initial.endsAt)) : "");
    let startsAt: string | undefined, endsAt: string | null | undefined;
    if (startChanged) {
      const start = new Date(`${date}T${startTime}:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validTime(startTime) || !Number.isFinite(start.getTime()) || localDate(start) !== date || start <= new Date()) return setError("Choose a valid future start date and time.");
      startsAt = start.toISOString();
    }
    if (endChanged) {
      if (!endDate && !endTime) endsAt = null;
      else {
        const end = new Date(`${endDate}T${endTime}:00`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || !validTime(endTime) || !Number.isFinite(end.getTime()) || localDate(end) !== endDate) return setError("Choose a valid end date and time, or clear both.");
        endsAt = end.toISOString();
      }
    }
    const count = Number(capacity);
    if (activityType === "group" && (!Number.isInteger(count) || count < 1 || count > 100)) return setError("Choose a capacity between 1 and 100.");
    const body: Record<string,unknown> = { title: title.trim(), description: description.trim(), type, category, budget, activityType, participationPolicy: policy, recurring, ...(activityType === "group" ? { capacity: count } : {}), ...(shouldValidateDetails ? { categoryDetails: effectiveDetails } : {}), ...(startsAt ? { startsAt } : {}), ...(endsAt !== undefined ? { endsAt } : {}), ...(venueId && venueId !== initial.venuePlaceId ? { venuePlaceId: venueId } : {}), ...(originId && originId !== initial.commuteOriginPlaceId ? { commuteOriginPlaceId: originId } : {}) };
    if (audienceChanged || (venueId !== initial.venuePlaceId && initial.audience?.distanceSource === "venue")) body.audience = { minAge: min, maxAge: max, gender, maxDistanceKm: distanceKm(distance), distanceUnit: distance.unit, distanceSource: source, ...(source === "user" && distanceKm(distance) !== null && distance.location ? { location: distance.location } : {}) };
    setBusy(true);
    try {
      await api(`/activities/${initial.id}`, { method: "PATCH", body: JSON.stringify(body) });
      await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["activity", initial.id] })]);
      router.back();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save changes."); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 12, paddingBottom: 40 }}>
    <Notice>Changes may require moderation. Existing participants remain joined; capacity cannot be lower than the number already accepted.</Notice>
    <Field label="Title" value={title} onChangeText={setTitle} maxLength={100} />
    <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={1500} />
    <Text style={text.label}>Plan type</Text>{tags((["need","offer","together"] as const).map(v => chip(v === "need" ? "I need" : v === "offer" ? "I can offer" : "Let's do together", type === v, () => setType(v))))}
    <Text style={text.label}>Category</Text>{tags(categoryList.filter(item => !item.allowedTypes || item.allowedTypes.includes(type)).map(item => chip(item.label, category === item.id, () => { if (category !== item.id) { setCategory(item.id); setDetails({}); setDetailsChanged(true); } })))}
    <Text style={text.label}>Plan details</Text><CategoryPlanFields category={category} details={details} errors={errors} onChange={value => { setDetails(value); setDetailsChanged(true); }} excludeKeys={category === "commute" && originId && venueId ? ["source", "destination"] : undefined} />
    {category === "commute" && <VenuePicker placeId={originId} name={originName} label="Starting point" placeholder="Search for starting point" onSelect={(id, name) => { setOriginId(id); setOriginName(name); }} />}
    <VenuePicker placeId={venueId} name={venueName} label={category === "commute" ? "Office destination" : "Venue"} onSelect={(id, name) => { setVenueId(id); setVenueName(name); }} />
    <Text style={text.label}>When</Text><DateTimeField label="Start date" mode="date" value={date} onChange={setDate} /><DateTimeField label="Start time" mode="time" value={startTime} onChange={setStartTime} /><DateTimeField label="End date (optional)" mode="date" value={endDate} onChange={setEndDate} /><DateTimeField label="End time (optional)" mode="time" value={endTime} onChange={setEndTime} />{(!!endDate || !!endTime) && <Button variant="outline" onPress={() => {setEndDate(""); setEndTime("");}}>Clear end date and time</Button>}
    {!initial.community && tags([chip("Repeat", recurring, () => setRecurring(!recurring))])}
    <Field label="Cost expectations" value={budget} onChangeText={setBudget} maxLength={200} />
    <Text style={text.label}>Who can join?</Text><Field label="Minimum age" keyboardType="number-pad" value={minAge} onChangeText={v => {setMinAge(v); setAudienceChanged(true);}} /><Field label="Maximum age" keyboardType="number-pad" value={maxAge} onChangeText={v => {setMaxAge(v); setAudienceChanged(true);}} />
    {tags((["both","male","female"] as const).map(v => chip(v === "both" ? "Everyone" : v === "male" ? "Men" : "Women", gender === v, () => {setGender(v); setAudienceChanged(true);} )))}
    <DistancePreference context="plan" value={distance} onChange={v => {setDistance(v); setAudienceChanged(true);}} distanceSource={source} onDistanceSourceChange={v => {setSource(v); setAudienceChanged(true);}} venueLabel={category === "commute" ? "Office destination" : "The venue"} />
    <Text style={text.label}>Participants</Text>{!initial.community && tags([chip("One to one", activityType === "one_on_one", () => setActivityType("one_on_one")), chip("Group", activityType === "group", () => setActivityType("group"))])}
    {activityType === "group" && <Field label="Available places" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} />}
    {initial.community && <><Text style={text.label}>Joining</Text>{tags([chip("Organiser approval", policy === "approval", () => setPolicy("approval")), chip("Open RSVP", policy === "open", () => setPolicy("open"))])}</>}
    {!!error && <Text accessibilityRole="alert" style={{ color: "#BA4034" }}>{error}</Text>}
    <Button loading={busy} onPress={() => void save()}>Save changes</Button>
  </View>;
}
