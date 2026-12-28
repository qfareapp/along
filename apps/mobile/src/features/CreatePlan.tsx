import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AgeRangeSlider from "../components/AgeRangeSlider";
import { router, useLocalSearchParams } from "expo-router";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  DemoNotice,
  Field,
  Header,
  Notice,
  Screen,
  card,
  text,
} from "../components/ui";
import { assets } from "./data";
import { useCategories } from "../services/categories";
import { useAlong } from "../store/useAlong";
import { api, demoMode } from "../services/api";
import { colors as c } from "../theme";
import { useRefreshPlans } from "../services/plans";
import { useCompletion } from "../services/onboarding";
import {
  DistancePreference,
  distanceKm,
  validDistance,
  type DistanceChoice,
} from "../components/DistancePreference";
import { CategoryPlanFields } from "./CategoryPlanFields";
import DateTimeField from "../components/DateTimeField";
import { commuteSchedule } from "./commuteSchedule";
import VenuePicker from "../components/VenuePicker";
import { localDate } from "../components/dateTime";
import {
  formatSchedule,
  scheduleRange,
  type ScheduleMode,
} from "./PlanSchedule";
import {
  validatePlanDetails,
  type PlanDetails,
} from "../../../../packages/plan-details/index.js";

const schema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Give your plan a title of at least 5 characters.")
    .max(100),
  description: z
    .string()
    .trim()
    .min(15, "Add a little more detail (at least 15 characters).")
    .max(1500),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD."),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, e.g. 18:00."),
  endDate: z.string(),
  endTime: z.string(),
  budget: z.string().max(200),
});
type Values = z.infer<typeof schema>;
type IconName = React.ComponentProps<typeof Ionicons>["name"];
/** Two-step progress bar with labels. */
function StepProgress({ step }: { step: number }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step + 1} of 2`}
      style={{ gap: 8, marginTop: 6, marginBottom: 16 }}
    >
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[0, 1].map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 5,
              borderRadius: 3,
              backgroundColor: i <= step ? c.coralBright : c.line,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: c.teal }}>
          1 · Your plan
        </Text>
        <Text
          style={{
            fontSize: 12,
            fontWeight: step === 1 ? "700" : "500",
            color: step === 1 ? c.teal : c.muted,
          }}
        >
          2 · Details & audience
        </Text>
      </View>
    </View>
  );
}
/** A titled card that groups related fields. */
function Section({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={[card, planStyles.section]}>
      <View style={planStyles.sectionHead}>
        <View style={planStyles.sectionIcon}>
          <Ionicons name={icon} size={16} color={c.teal} />
        </View>
        <Text style={[text.label, { fontSize: 15 }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}
/** A selectable tile with an icon, used for plan type, group size and gender. */
function Choice({
  selected,
  onPress,
  icon,
  label,
  sub,
  role = "button",
  a11yLabel,
}: {
  selected: boolean;
  onPress: () => void;
  icon: IconName;
  label: string;
  sub?: string;
  role?: "button" | "radio";
  a11yLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={role === "radio" ? { checked: selected } : { selected }}
      onPress={onPress}
      style={({ pressed }) => [
        planStyles.choice,
        selected && planStyles.choiceOn,
        pressed && { opacity: 0.85 },
      ]}
    >
      <Ionicons name={icon} size={22} color={selected ? c.white : c.teal} />
      <Text
        style={{
          fontSize: 12,
          fontWeight: "700",
          textAlign: "center",
          color: selected ? c.white : c.charcoal,
        }}
      >
        {label}
      </Text>
      {!!sub && (
        <Text
          style={{
            fontSize: 10,
            textAlign: "center",
            color: selected ? "#CFE3E1" : c.muted,
          }}
        >
          {sub}
        </Text>
      )}
    </Pressable>
  );
}
/** Live "your plan happens…" banner. */
function WhenSummary({ summary }: { summary: { text: string; hint: string } }) {
  const ok = !!summary.text;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[planStyles.when, !ok && { backgroundColor: "#FDECE8" }]}
    >
      <Ionicons
        name={ok ? "calendar" : "alert-circle-outline"}
        size={22}
        color={ok ? c.white : "#BA4034"}
      />
      <View style={{ flex: 1 }}>
        <Text
          style={{
            fontSize: ok ? 15 : 13,
            fontWeight: "800",
            color: ok ? c.white : "#BA4034",
          }}
        >
          {ok ? summary.text : summary.hint}
        </Text>
        {ok && (
          <Text style={{ fontSize: 12, color: "#CFE3E1" }}>{summary.hint}</Text>
        )}
      </View>
    </View>
  );
}
/** Small text button that adds or removes an optional end date/time. */
function AddEndLink({
  on,
  addLabel,
  removeLabel,
  onPress,
}: {
  on: boolean;
  addLabel: string;
  removeLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }}
    >
      <Ionicons
        name={on ? "close-circle-outline" : "add-circle-outline"}
        size={18}
        color={on ? c.muted : c.coralBright}
      />
      <Text style={{ fontWeight: "700", color: on ? c.muted : c.coralBright }}>
        {on ? removeLabel : addLabel}
      </Text>
    </Pressable>
  );
}
const planStyles = StyleSheet.create({
  when: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.teal,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
  },
  pillOn: { backgroundColor: c.teal, borderColor: c.teal },
  section: { padding: 16, gap: 14, marginBottom: 14, borderRadius: 22 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  sectionIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.soft,
  },
  choice: {
    flex: 1,
    minHeight: 78,
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 10,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  choiceOn: { backgroundColor: c.teal, borderColor: c.teal },
  quick: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: "center",
    backgroundColor: c.soft,
  },
  quickOn: { backgroundColor: c.teal },
  ageBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#FFE9DF",
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    marginBottom: 14,
    borderRadius: 20,
    backgroundColor: c.teal,
  },
  summaryIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
});

export default function CreatePlan() {
  const completion = useCompletion();
  const params = useLocalSearchParams<{
    category?: string;
    communityId?: string;
  }>();
  const [communityRequestId] = useState(
    () => `plan_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  );
  const [participationPolicy, setParticipationPolicy] = useState<
    "approval" | "open"
  >("approval");
  const [similarPlans, setSimilarPlans] = useState<
    { _id: string; title: string }[]
  >([]);
  const [similarKey, setSimilarKey] = useState("");
  const [approvedSimilarKey, setApprovedSimilarKey] = useState("");
  const refreshPlans = useRefreshPlans();
  const [activityType, setActivityType] = useState<"one_on_one" | "group">(
    params.communityId ? "group" : "one_on_one",
  );
  const [capacity, setCapacity] = useState("4");
  const [venuePlaceId, setVenuePlaceId] = useState<string | undefined>();
  const [venueName, setVenueName] = useState("");
  const [commuteOriginId, setCommuteOriginId] = useState<string | undefined>();
  const [commuteOriginName, setCommuteOriginName] = useState("");
  const [commuteDestinationId, setCommuteDestinationId] = useState<string | undefined>();
  const [commuteDestinationName, setCommuteDestinationName] = useState("");
  const [minAge, setMinAge] = useState("18"),
    [maxAge, setMaxAge] = useState("60");
  const [gender, setGender] = useState<"male" | "female" | "both">("both");
  const [distance, setDistance] = useState<DistanceChoice>({
    range: "",
    unit: "km",
  });
  const [repeatCommute, setRepeatCommute] = useState(false);
  const [distanceSource, setDistanceSource] = useState<"user" | "venue">("user");
  const coordinates = completion.data?.profile.approximateLocation?.coordinates;
  const planDistance = {
    ...distance,
    location:
      distance.location ??
      (coordinates?.length === 2
        ? { longitude: coordinates[0], latitude: coordinates[1] }
        : undefined),
  };
  function resetAudience() {
    setMinAge("18");
    setMaxAge("60");
    setGender("both");
    setDistance({ range: "", unit: "km" });
    setDistanceSource("user");
    setRepeatCommute(false);
  }
  const categoryQuery = useCategories();
  const state = useAlong();
  const client = useQueryClient();
  const [type, setType] = useState<"need" | "offer" | "together">("need");
  const categories = categoryQuery.categories.filter(
    (cat) => !cat.allowedTypes || cat.allowedTypes.includes(type),
  );
  const [category, setCategory] = useState(params.category ?? "");
  const [categoryDrafts, setCategoryDrafts] = useState<
    Record<string, PlanDetails>
  >({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
  const details = categoryDrafts[category] ?? {};
  const selectedCategory = categories.find((cat) => cat.id === category);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [reviewPending, setReviewPending] = useState(false);
  const [tomorrow] = useState(() => localDate(new Date(Date.now() + 86400000)));
  const [dateMode, setDateMode] = useState<ScheduleMode>("exact");
  const [timeMode, setTimeMode] = useState<ScheduleMode>("exact");
  // Commute and travel already carry their own schedule fields.
  const flexibleSchedule = category !== "commute" && category !== "travel";
  const schedule = flexibleSchedule
    ? { dateMode, timeMode }
    : ({ dateMode: "exact", timeMode: "exact" } as const);
  const {
    control,
    handleSubmit,
    trigger,
    reset,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: "",
      description: "",
      date: tomorrow,
      time: "18:00",
      endDate: "",
      endTime: "20:00",
      budget: "Decide together",
    },
  });
  const planDate = useWatch({ control, name: "date" });
  const planTime = useWatch({ control, name: "time" });
  const planEndDate = useWatch({ control, name: "endDate" });
  const planEndTime = useWatch({ control, name: "endTime" });
  const whenRange = scheduleRange({
    schedule,
    date: planDate,
    endDate: planEndDate,
    time: planTime,
    endTime: planEndTime,
  });
  const whenSummary =
    "error" in whenRange
      ? { text: "", hint: whenRange.error }
      : {
          text: formatSchedule(
            whenRange.startsAt.toISOString(),
            whenRange.endsAt?.toISOString() ?? null,
            schedule,
          ),
          hint: (() => {
            const days = Math.round(
              (new Date(whenRange.startsAt).setHours(0, 0, 0, 0) -
                new Date().setHours(0, 0, 0, 0)) /
                86400000,
            );
            return days === 0
              ? "Today"
              : days === 1
                ? "Tomorrow"
                : `In ${days} days`;
          })(),
        };
  async function publish(value: Values) {
    setError("");
    const selectedVenueId = category === "commute" ? commuteDestinationId : venuePlaceId;
    if (category === "commute" && (demoMode ? !commuteOriginName.trim() || !commuteDestinationName.trim() : !commuteOriginId || !commuteDestinationId)) {
      setError("Select both the starting point and office destination from the suggestions.");
      return;
    }
    if (category !== "commute" && (demoMode ? venueName.trim().length < 2 : !selectedVenueId)) {
      setError(demoMode ? "Enter a venue for your preview plan." : "Select a venue from the suggestions before publishing.");
      return;
    }
    const lower = Number(minAge),
      upper = Number(maxAge);
    if (
      !/^\d{2,3}$/.test(minAge) ||
      !/^\d{2,3}$/.test(maxAge) ||
      lower < 18 ||
      upper > 60 ||
      lower > upper
    ) {
      setError(
        "Choose an age range from 18 to 60, with minimum age no higher than maximum age.",
      );
      return;
    }
    if (!validDistance(distanceSource === "venue" ? { ...planDistance, location: { latitude: 0, longitude: 0 } } : planDistance)) {
      setError(
        "Choose a valid distance and set an approximate location for this plan.",
      );
      return;
    }
    const audience = {
      minAge: lower,
      maxAge: upper,
      gender,
      maxDistanceKm: distanceKm(planDistance),
      distanceUnit: distance.unit,
      distanceSource,
    };
    const categoryDetails = Object.fromEntries(
      Object.entries(details).map(([key, entry]) => [
        key,
        typeof entry === "string" ? entry.trim() : entry,
      ]),
    );
    if (category === "commute") {
      categoryDetails.source = demoMode ? commuteOriginName.trim() : "See starting point below";
      categoryDetails.destination = demoMode ? commuteDestinationName.trim() : "See office destination below";
    }
    const problems = validatePlanDetails(category, categoryDetails);
    setDetailErrors(problems);
    if (Object.keys(problems).length) {
      setError("Complete the category details below before publishing.");
      return;
    }
    if (
      activityType === "group" &&
      (!Number.isInteger(Number(capacity)) ||
        Number(capacity) < 1 ||
        Number(capacity) > 100)
    ) {
      setError("Choose between 1 and 100 available places.");
      return;
    }
    if (!selectedCategory) {
      setError("Choose an available category before publishing.");
      setStep(0);
      return;
    }
    const range = category === "commute"
      ? commuteSchedule(categoryDetails.workingDays as string[], String(categoryDetails.departureTime), String(categoryDetails.returnTime), repeatCommute && !params.communityId)
      : scheduleRange({ schedule, date: value.date, endDate: value.endDate, time: value.time, endTime: value.endTime });
    if ("error" in range) {
      setError(range.error);
      return;
    }
    const startsAt = range.startsAt;
    const endsAt = category === "travel"
      ? new Date(`${categoryDetails.returnDate}T23:59:59`)
      : range.endsAt;
    if (endsAt && endsAt <= startsAt) {
      setDetailErrors({
        returnDate: "Return date must be on or after your departure date.",
      });
      return;
    }
    try {
      if (params.communityId && !demoMode) {
        const key = JSON.stringify([
          value.title,
          startsAt.toISOString(),
          selectedVenueId,
        ]);
        if (approvedSimilarKey !== key) {
          const similar = await api<{ _id: string; title: string }[]>(
            `/communities/${params.communityId}/plans/similar?title=${encodeURIComponent(value.title)}&startsAt=${startsAt.toISOString()}&venuePlaceId=${encodeURIComponent(selectedVenueId!)}`,
          );
          if (similar.length) {
            setSimilarPlans(similar);
            setSimilarKey(key);
            return;
          }
        }
      }
      let id = `local-${new Date().getTime()}`;
      if (demoMode)
        state.addPlan({
          id,
          type,
          title: value.title,
          description: value.description,
          category,
          zone: category === "commute" ? "Office commute" : venueName.trim(),
          time: startsAt.toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          }),
          startsAt: startsAt.toISOString(),
          categoryDetails,
          audience,
          creator: state.name,
          people: 0,
          need: type === "offer" ? "Open to company" : "Looking for company",
          image:
            category === "commute"
              ? assets.carpool
              : category === "travel"
                ? assets.travel
                : assets.coffee,
        });
      else {
        const result = await api<{ _id: string; status: string }>(
          "/activities",
          {
            method: "POST",
            body: JSON.stringify({
              type,
              ...(params.communityId
                ? {
                    communityId: params.communityId,
                    clientId: communityRequestId,
                    participationPolicy,
                  }
                : {}),
              title: value.title,
              description: value.description,
              category,
              zone: "See selected venue",
              venuePlaceId: selectedVenueId,
              ...(category === "commute" ? { commuteOriginPlaceId: commuteOriginId } : {}),
              startsAt: startsAt.toISOString(),
              budget: value.budget,
              recurring: !params.communityId && category === "commute" && repeatCommute,
              categoryDetails,
              audience: {
                ...audience,
                ...(audience.maxDistanceKm != null && distanceSource === "user"
                  ? { location: planDistance.location }
                  : {}),
              },
              ...(endsAt ? { endsAt: endsAt.toISOString() } : {}),
              ...(flexibleSchedule ? { schedule } : {}),
              activityType: params.communityId ? "group" : activityType,
              ...(activityType === "group" || params.communityId
                ? { capacity: Number(capacity) }
                : {}),
            }),
          },
        );
        id = result._id;
        await client.invalidateQueries({ queryKey: ["activities"] });
        if (params.communityId) {
          await client.invalidateQueries({ queryKey: ["community-plans", params.communityId] });
          void client.invalidateQueries({ queryKey: ["community", params.communityId] });
        }
        await refreshPlans();
        if (result.status === "paused") {
          reset();
          setVenuePlaceId(undefined);
          setVenueName("");
          setCommuteOriginId(undefined); setCommuteOriginName(""); setCommuteDestinationId(undefined); setCommuteDestinationName("");
          resetAudience();
          setCategoryDrafts({});
          setDetailErrors({});
          setStep(0);
          setReviewPending(true);
          return;
        }
      }
      reset();
      setVenuePlaceId(undefined);
      setVenueName("");
      setCommuteOriginId(undefined); setCommuteOriginName(""); setCommuteDestinationId(undefined); setCommuteDestinationName("");
      resetAudience();
      setCategoryDrafts({});
      setDetailErrors({});
      setStep(0);
      router.replace(`/activity?id=${id}&created=true`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not publish your plan.");
    }
  }
  const field = (
    name: keyof Values,
    label: string,
    placeholder: string,
    multiline = false,
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) =>
        name === "date" ||
        name === "time" ||
        name === "endDate" ||
        name === "endTime" ? (
          <DateTimeField
            label={label}
            mode={name === "date" || name === "endDate" ? "date" : "time"}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            error={errors[name]?.message}
            minimumDate={
              name === "date"
                ? localDate()
                : name === "endDate"
                  ? planDate || localDate()
                  : undefined
            }
          />
        ) : (
          <Field
            label={label}
            placeholder={placeholder}
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            multiline={multiline}
            error={errors[name]?.message}
          />
        )
      }
    />
  );
  return (
    <Screen key={step} width="reading">
      {params.communityId && (
        <View style={{ gap: 10, marginBottom: 14 }}>
          <Text style={text.label}>Community group plan</Text>
          <Text style={text.muted}>Who can join this plan?</Text>
          <Button
            variant={participationPolicy === "approval" ? "primary" : "outline"}
            onPress={() => setParticipationPolicy("approval")}
          >
            Organiser approval
          </Button>
          <Button
            variant={participationPolicy === "open" ? "primary" : "outline"}
            onPress={() => setParticipationPolicy("open")}
          >
            Open RSVP · up to capacity
          </Button>
        </View>
      )}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Header
          title="Create a Plan"
          subtitle="Post what you need or want to do."
          back
        />
        {!!similarPlans.length && (
          <View style={{ gap: 10, marginBottom: 16 }}>
            <Notice>
              A similar plan already exists. Would you like to view it before
              creating another?
            </Notice>
            {similarPlans.map((plan) => (
              <Button
                key={plan._id}
                variant="outline"
                onPress={() => router.push(`/activity?id=${plan._id}`)}
              >
                {plan.title}
              </Button>
            ))}
            <Button
              onPress={() => {
                setApprovedSimilarKey(similarKey);
                setSimilarPlans([]);
              }}
            >
              Continue creating
            </Button>
          </View>
        )}
        {reviewPending && (
          <Notice>
            Your plan has been submitted for moderation. It will appear in
            discovery after approval.
          </Notice>
        )}
        <StepProgress step={step} />
        {step === 0 && (
          <Section icon="sparkles-outline" title="What kind of plan?">
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(
                [
                  { id: "need", label: "I Need", sub: "Ask for company", icon: "hand-right-outline" },
                  { id: "offer", label: "I Can Offer", sub: "Open a spot", icon: "gift-outline" },
                  { id: "together", label: "Let’s Do Together", sub: "Plan side by side", icon: "people-outline" },
                ] as const
              ).map((item) => (
                <Choice
                  key={item.id}
                  selected={type === item.id}
                  onPress={() => setType(item.id)}
                  icon={item.icon}
                  label={item.label}
                  sub={item.sub}
                />
              ))}
            </View>
          </Section>
        )}
        {step === 0 ? (
          <>
            <Section icon="create-outline" title="The basics">
              {field(
                "title",
                "What’s the plan?",
                "e.g. Coffee and a conversation",
              )}
              {field(
                "description",
                "What are you looking for?",
                "e.g. Need a carpool partner to office, someone to explore new cafés, or a travel buddy.",
                true,
              )}
            </Section>
            <Section icon="grid-outline" title="Pick a category">
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {categories.map((cat) => {
                  const on = category === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`Category: ${cat.label}`}
                      aria-pressed={on}
                      onPress={() => {
                        setCategory(cat.id);
                        setDetailErrors({});
                        setError("");
                      }}
                      style={({ pressed }) => ({
                        width: "30.5%",
                        flexGrow: 1,
                        minHeight: 88,
                        borderRadius: 18,
                        borderWidth: on ? 1.5 : 1,
                        borderColor: on ? c.coralBright : c.line,
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        paddingHorizontal: 6,
                        backgroundColor: on ? "#FFE9DF" : c.white,
                        opacity: pressed ? 0.85 : 1,
                      })}
                    >
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: on ? c.coralBright : c.soft,
                        }}
                      >
                        <Ionicons
                          name={cat.icon}
                          size={20}
                          color={on ? c.white : c.teal}
                        />
                      </View>
                      <Text
                        numberOfLines={2}
                        style={{
                          fontSize: 12,
                          fontWeight: on ? "700" : "500",
                          textAlign: "center",
                          color: on ? c.coralBright : c.charcoal,
                        }}
                      >
                        {cat.label}
                      </Text>
                      {on && (
                        <Ionicons
                          name="checkmark-circle"
                          color={c.coralBright}
                          size={16}
                          style={{ position: "absolute", top: 6, right: 6 }}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
              {!demoMode && categoryQuery.isPending && (
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <ActivityIndicator color={c.teal} />
                  <Text style={text.muted}>Loading categories…</Text>
                </View>
              )}
              {!demoMode && categoryQuery.error ? (
                <>
                  <Text accessibilityRole="alert" style={{ color: "#BA4034" }}>
                    Couldn&apos;t load categories. {categoryQuery.error.message}
                  </Text>
                  <Button
                    variant="outline"
                    onPress={() => void categoryQuery.refetch()}
                  >
                    Retry Categories
                  </Button>
                </>
              ) : (
                !categoryQuery.isPending &&
                !categories.length && (
                  <Notice>
                    No categories are currently enabled for this type of plan.
                    Try another plan type or ask the admin to enable categories.
                  </Notice>
                )
              )}
            </Section>
            <Button
              disabled={!selectedCategory}
              onPress={() => {
                void trigger(["title", "description"]).then((ok) => {
                  if (ok && selectedCategory) setStep(1);
                });
              }}
            >
              {selectedCategory ? `Next · ${selectedCategory.label}` : "Pick a category to continue"}
            </Button>
            {!!error && (
              <Text
                accessibilityRole="alert"
                style={{ color: "#BA4034", marginTop: 12 }}
              >
                {error}
              </Text>
            )}
          </>
        ) : (
          <>
            {!!selectedCategory && (
              <View style={planStyles.summary}>
                <View style={planStyles.summaryIcon}>
                  <Ionicons name={selectedCategory.icon} size={20} color={c.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.white, fontWeight: "700", fontSize: 15 }}>
                    {selectedCategory.label}
                  </Text>
                  <Text numberOfLines={1} style={{ color: "#CFE3E1", fontSize: 12 }}>
                    {getValues("title") || "Your plan"}
                  </Text>
                </View>
              </View>
            )}
            <Section icon="options-outline" title="Plan details">
              {category === "commute" && (demoMode ? <>
                <Field label="Starting point" value={commuteOriginName} onChangeText={setCommuteOriginName} placeholder="Enter starting point" />
                <Field label="Office destination" value={commuteDestinationName} onChangeText={setCommuteDestinationName} placeholder="Enter office destination" />
              </> : <>
                <VenuePicker placeId={commuteOriginId} name={commuteOriginName} label="Starting point (required)" placeholder="Search for a starting point" helper="The starting point is visible to everyone who can view this plan." onSelect={(id, name) => { setCommuteOriginId(id); setCommuteOriginName(name); }} />
                <VenuePicker placeId={commuteDestinationId} name={commuteDestinationName} label="Office destination (required)" placeholder="Search for the office destination" helper="The office destination is visible to everyone who can view this plan." onSelect={(id, name) => { setCommuteDestinationId(id); setCommuteDestinationName(name); }} />
              </>)}
              <CategoryPlanFields
                category={category}
                minimumDate={planDate}
                details={details}
                errors={detailErrors}
                excludeKeys={
                  category === "commute"
                    ? ["workingDays", "source", "destination"]
                    : category === "travel"
                      ? ["returnDate"]
                      : undefined
                }
                onChange={(next) => {
                  setCategoryDrafts((previous) => ({
                    ...previous,
                    [category]: next,
                  }));
                  setDetailErrors({});
                }}
              />
            </Section>
            {category !== "commute" && <Section icon="location-outline" title="Where">
              {demoMode ? <Field label="Venue" placeholder="Enter a venue for preview" value={venueName} onChangeText={setVenueName} maxLength={100} /> : <VenuePicker placeId={venuePlaceId} name={venueName} onSelect={(id, name) => { setVenuePlaceId(id); setVenueName(name); }} />}
              <Notice>Choose a public place for your first meeting.</Notice>
            </Section>}
            <Section icon="calendar-outline" title="When">
              {category === "commute" && <CategoryPlanFields category={category} onlyKeys={["workingDays"]} details={details} errors={detailErrors} onChange={(next) => { setCategoryDrafts(previous => ({ ...previous, [category]: next })); setDetailErrors({}); }} />}
              {category === "commute" && <>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: repeatCommute, disabled: !!params.communityId }} disabled={!!params.communityId} onPress={() => setRepeatCommute(!repeatCommute)} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12, opacity: params.communityId ? 0.5 : 1 }}>
                  <Ionicons name={repeatCommute ? "checkbox" : "square-outline"} size={24} color={c.teal} />
                  <Text style={text.label}>Repeat every week</Text>
                </Pressable>
                <Text style={text.muted}>{params.communityId ? "Community plans currently support one week only." : repeatCommute ? "This plan stays available on the selected working days each week." : "The selected working days apply once over the coming week."}</Text>
              </>}
              {flexibleSchedule && <WhenSummary summary={whenSummary} />}
              {category !== "commute" && <><View style={{ gap: 8 }}>
                <Text style={text.label}>
                  {category === "commute"
                    ? "First working day"
                    : category === "travel"
                      ? "Departure day"
                      : "Day"}
                </Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {([0, 1] as const).map((days) => {
                    const date = new Date();
                    date.setDate(date.getDate() + days);
                    const target = localDate(date);
                    const selected = planDate === target;
                    return <Pressable key={days} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => {
                      setValue("date", target, { shouldDirty: true, shouldValidate: true });
                      if (dateMode === "range" && getValues("endDate") <= target) {
                        const end = new Date(`${target}T12:00:00`);
                        end.setDate(end.getDate() + 1);
                        setValue("endDate", localDate(end), { shouldDirty: true });
                      }
                    }} style={[planStyles.quick, selected && planStyles.quickOn]}><Ionicons name={days === 0 ? "sunny-outline" : "partly-sunny-outline"} size={16} color={selected ? c.white : c.teal} /><Text style={{ color: selected ? c.white : c.teal, fontWeight: "700" }}>{days === 0 ? "Today" : "Tomorrow"}</Text></Pressable>;
                  })}
                </View>
              </View>
              {category === "travel" ? (
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    {field("date", "Departure date", "YYYY-MM-DD")}
                  </View>
                  <View style={{ flex: 1 }}>
                    <DateTimeField
                      label="Return date"
                      mode="date"
                      value={
                        typeof details.returnDate === "string"
                          ? details.returnDate
                          : ""
                      }
                      minimumDate={planDate || localDate()}
                      error={detailErrors.returnDate}
                      onChange={(next) => {
                        setCategoryDrafts((previous) => ({
                          ...previous,
                          [category]: { ...details, returnDate: next },
                        }));
                        setDetailErrors({});
                      }}
                    />
                  </View>
                </View>
              ) : (
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  {field(
                    "date",
                    schedule.dateMode === "range" ? "From" : "Or pick a date",
                    "YYYY-MM-DD",
                  )}
                </View>
                {schedule.dateMode === "range" && (
                  <View style={{ flex: 1 }}>
                    {field("endDate", "To", "YYYY-MM-DD")}
                  </View>
                )}
                {!flexibleSchedule && category !== "commute" && category !== "travel" && (
                  <View style={{ flex: 1 }}>
                    {field("time", "Time", "18:00")}
                  </View>
                )}
              </View>
              )}
              {category === "travel" && field("time", "Departure time", "18:00")}
              </>}
              {flexibleSchedule && (
                <AddEndLink
                  on={dateMode === "range"}
                  addLabel="Runs over several days? Add an end date"
                  removeLabel="Remove end date"
                  onPress={() => {
                    const mode = dateMode === "range" ? "exact" : "range";
                    setDateMode(mode);
                    const start = getValues("date");
                    if (mode === "range" && getValues("endDate") <= start)
                      setValue(
                        "endDate",
                        localDate(
                          new Date(
                            new Date(`${start}T12:00:00`).getTime() + 86400000,
                          ),
                        ),
                      );
                  }}
                />
              )}
              {flexibleSchedule && (
                <>
                  <View style={{ gap: 8 }}>
                    <Text style={text.label}>Time of day</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {(
                        [
                          ["Morning", "09:00", "partly-sunny-outline"],
                          ["Afternoon", "14:00", "sunny-outline"],
                          ["Evening", "18:00", "cloudy-night-outline"],
                          ["Night", "20:30", "moon-outline"],
                        ] as const
                      ).map(([label, value, icon]) => {
                        const selected = planTime === value;
                        return (
                          <Pressable
                            key={label}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => setValue("time", value, { shouldDirty: true, shouldValidate: true })}
                            style={[planStyles.pill, selected && planStyles.pillOn]}
                          >
                            <Ionicons name={icon} size={14} color={selected ? c.white : c.teal} />
                            <Text style={{ fontSize: 12, fontWeight: "700", color: selected ? c.white : c.teal }}>
                              {label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      {field("time", timeMode === "range" ? "Starts" : "Start time", "18:00")}
                    </View>
                    {timeMode === "range" && (
                      <View style={{ flex: 1 }}>
                        {field("endTime", "Ends", "20:00")}
                      </View>
                    )}
                  </View>
                  <AddEndLink
                    on={timeMode === "range"}
                    addLabel="Add an end time"
                    removeLabel="Remove end time"
                    onPress={() => {
                      const mode = timeMode === "range" ? "exact" : "range";
                      setTimeMode(mode);
                      if (mode === "range") {
                        const [h, m] = getValues("time").split(":").map(Number);
                        const end = Math.min(h * 60 + m + 120, 23 * 60 + 59);
                        setValue(
                          "endTime",
                          `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`,
                        );
                      }
                    }}
                  />
                </>
              )}
            </Section>
            <Section icon="people-outline" title="Group size & cost">
              <View style={{ flexDirection: "row", gap: 10 }}>
                {(
                  [
                    { kind: "one_on_one", label: "One-on-one", icon: "person-outline" },
                    { kind: "group", label: "Small group", icon: "people-outline" },
                  ] as const
                ).map((item) => (
                  <Choice
                    key={item.kind}
                    selected={activityType === item.kind}
                    icon={item.icon}
                    label={item.label}
                    onPress={() => {
                      if (!params.communityId || item.kind === "group")
                        setActivityType(item.kind);
                    }}
                  />
                ))}
              </View>
              {activityType === "group" && (
                <Field
                  label="Available places (excluding you)"
                  value={capacity}
                  onChangeText={setCapacity}
                  keyboardType="number-pad"
                />
              )}
              {field("budget", "Cost expectations", "e.g. Split the bill")}
            </Section>
            <Section icon="person-add-outline" title="Who would you like to join?">
              <View style={planStyles.ageBadge}>
                <Ionicons name="calendar-number-outline" size={16} color={c.coralBright} />
                <Text style={{ color: c.coralBright, fontWeight: "700" }}>
                  Ages {minAge}–{maxAge}
                </Text>
              </View>
              <AgeRangeSlider min={Number(minAge)} max={Number(maxAge)} onMinChange={value => setMinAge(String(value))} onMaxChange={value => setMaxAge(String(value))} />
              <Text style={text.muted}>Along is for adults aged 18 and over.</Text>
              <Text style={text.label}>Gender</Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {(
                  [
                    { choice: "male", label: "Male", icon: "male-outline" },
                    { choice: "female", label: "Female", icon: "female-outline" },
                    { choice: "both", label: "Everyone", icon: "people-circle-outline" },
                  ] as const
                ).map((item) => (
                  <Choice
                    key={item.choice}
                    role="radio"
                    selected={gender === item.choice}
                    icon={item.icon}
                    label={item.label}
                    a11yLabel={item.choice === "both" ? "Both" : item.label}
                    onPress={() => setGender(item.choice)}
                  />
                ))}
              </View>
              <Text style={text.muted}>
                Everyone means no gender restriction. Existing discovery privacy
                and eligibility settings still apply.
              </Text>
              <DistancePreference
                context="plan"
                value={planDistance}
                onChange={setDistance}
                venueLabel={category === "commute" ? "Office destination" : "The venue"}
                distanceSource={distanceSource}
                onDistanceSourceChange={setDistanceSource}
              />
            </Section>
            {error && (
              <Text
                accessibilityRole="alert"
                style={{ color: "#BA4034", marginBottom: 15 }}
              >
                {error}
              </Text>
            )}
            <Button
              loading={isSubmitting}
              variant="coral"
              icon="rocket-outline"
              onPress={handleSubmit(publish)}
            >
              {demoMode ? "Publish Preview Plan" : "Publish Plan"}
            </Button>
            <Pressable
              accessibilityRole="button"
              onPress={() => setStep(0)}
              style={{ padding: 20 }}
            >
              <Text style={{ textAlign: "center", color: c.teal, fontWeight: "600" }}>
                ← Back to plan details
              </Text>
            </Pressable>
          </>
        )}
        <DemoNotice />
      </KeyboardAvoidingView>
    </Screen>
  );
}
