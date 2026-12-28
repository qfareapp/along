import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { MemberPhoto } from "./LiveDiscover";
import { planTypeLabels } from "../components/PlanTypeBadge";
import type { PlanRecord } from "../services/plans";
import { colors as c, shadow } from "../theme";

/** "Sat, 2 Jan · 3 pm": minutes only when they aren't on the hour. */
function dateLabel(plan: PlanRecord) {
  if (plan.recurring && plan.category === "commute") return "Repeats weekly";
  const date = new Date(plan.startsAt);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const hours = date.getHours(),
    minutes = date.getMinutes();
  const time = `${hours % 12 || 12}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""} ${hours < 12 ? "am" : "pm"}`;
  const now = new Date();
  const days = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86400000,
  );
  if (days === 0) return `Today · ${time}`;
  if (days === 1) return `Tomorrow · ${time}`;
  const weekday = date.toLocaleDateString([], { weekday: "short" });
  const month = date.toLocaleDateString([], { month: "short" });
  return `${weekday}, ${date.getDate()} ${month} · ${time}`;
}
/** Compact plan card for the Social feed, led by the organiser's photo. */
export const SocialPlanCard = memo(function SocialPlanCard({
  plan,
}: {
  plan: PlanRecord;
}) {
  const group = plan.activityType === "group";
  const joined = Math.max(0, plan.joinedCount ?? 0);
  const badge = plan.recurring
    ? "Recurring plan"
    : new Date(plan.startsAt).getTime() <= Date.now()
      ? "Ongoing plan"
      : plan.category === "events"
        ? "Upcoming event"
        : "Upcoming plan";
  return (
    <View style={s.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${plan.title} by ${plan.creator.name}`}
        accessibilityHint={`Plan type: ${planTypeLabels[plan.type]}`}
        onPress={() => router.push(`/activity?id=${plan._id}`)}
        style={({ pressed }) => [
          s.card,
          pressed && { transform: [{ scale: 0.99 }], opacity: 0.92 },
        ]}
      >
        <View style={s.top}>
          <MemberPhoto
            id={plan.creator.photoId ?? undefined}
            resizeMode="cover"
            style={s.photo}
          />
          <View style={s.info}>
            <View style={s.pill}>
              <Ionicons name="ticket-outline" size={17} color={c.white} />
              <Text numberOfLines={1} style={s.pillText}>
                {badge}
              </Text>
            </View>
            <Text numberOfLines={2} style={s.title}>
              {plan.title}
            </Text>
            <View style={s.meta}>
              <Ionicons name="calendar-outline" size={16} color="#5B5753" />
              <Text numberOfLines={1} style={s.metaText}>
                {dateLabel(plan)}
              </Text>
              {!!plan.zone && (
                <>
                  <View style={s.divider} />
                  <Ionicons name="location-outline" size={16} color="#5B5753" />
                  <Text numberOfLines={1} style={[s.metaText, { flexShrink: 1 }]}>
                    {plan.zone}
                  </Text>
                </>
              )}
            </View>
          </View>
        </View>
        <View style={s.bottom}>
          {!!plan.joinedPhotos?.length && (
            <View style={{ flexDirection: "row" }}>
              {plan.joinedPhotos.slice(0, 3).map((photo, index) => (
                <MemberPhoto
                  key={photo}
                  id={photo}
                  resizeMode="cover"
                  style={[
                    s.face,
                    { marginLeft: index === 0 ? 0 : -12, zIndex: 3 - index },
                  ]}
                />
              ))}
            </View>
          )}
          <Text numberOfLines={1} style={s.joinedText}>
            {joined > 0
              ? `${joined} joined`
              : group
                ? "Be the first to join"
                : `By ${plan.creator.name}`}
          </Text>
          <View style={s.arrow}>
            <Ionicons name="arrow-forward" size={22} color={c.white} />
          </View>
        </View>
      </Pressable>
    </View>
  );
});
const s = StyleSheet.create({
  wrapper: { marginHorizontal: 14, marginBottom: 6 },
  card: {
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "#E9D3C7",
    backgroundColor: "#FDF4EE",
    padding: 14,
    gap: 12,
    ...shadow,
  },
  top: { flexDirection: "row", gap: 14 },
  photo: { width: 112, height: 118, borderRadius: 26 },
  info: { flex: 1, minWidth: 0, gap: 8, justifyContent: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#0B5C4D",
  },
  pillText: { fontSize: 14, fontWeight: "800", color: c.white, flexShrink: 1 },
  title: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: "#111",
  },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { fontSize: 13, color: "#4F4B48" },
  divider: {
    width: 1,
    height: 20,
    marginHorizontal: 6,
    backgroundColor: "#D8C7BC",
  },
  bottom: { flexDirection: "row", alignItems: "center", gap: 12 },
  face: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2.5,
    borderColor: "#FFFDF9",
    backgroundColor: c.soft,
    overflow: "hidden",
  },
  joinedText: { flex: 1, fontSize: 16, color: "#4F4B48" },
  arrow: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B5C4D",
  },
});
