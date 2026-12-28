import React, { memo, useState, type ComponentProps } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { card, text } from "../components/ui";
import { sharePlan } from "../services/sharePlan";
import { PlanTypeBadge, planTypeLabels } from "../components/PlanTypeBadge";
import { MemberPhoto } from "./LiveDiscover";
import { colors as c, shadow } from "../theme";
import {
  type PlanCategory,
  type PlanRecord,
  useSavePlan,
} from "../services/plans";
export const categoryCovers: Record<string, ImageSourcePropType> = {
  coffee: require("../../assets/categories/coffee.png"),
  commute: require("../../assets/categories/commute.png"),
  travel: require("../../assets/categories/travel.png"),
  food: require("../../assets/categories/food.png"),
  shopping: require("../../assets/categories/shopping.png"),
  fitness: require("../../assets/categories/fitness.png"),
  movies: require("../../assets/categories/movies.png"),
  hobbies: require("../../assets/categories/hobbies.png"),
  sports: require("../../assets/categories/sports.png"),
  learning: require("../../assets/categories/learning.png"),
  events: require("../../assets/categories/events.png"),
  culture: require("../../assets/categories/culture.png"),
  volunteering: require("../../assets/categories/volunteering.png"),
};
/** Short names and solid icons for the filter row, listed in display order. */
const categoryFilters: Record<
  string,
  { label: string; icon: ComponentProps<typeof Ionicons>["name"] }
> = {
  food: { label: "Food & Drinks", icon: "restaurant" },
  travel: { label: "Travel", icon: "airplane" },
  fitness: { label: "Fitness", icon: "barbell" },
  movies: { label: "Movies", icon: "film" },
  commute: { label: "Commute", icon: "car" },
  shopping: { label: "Shopping", icon: "bag-handle" },
  hobbies: { label: "Hobbies", icon: "color-palette" },
  sports: { label: "Sports", icon: "football" },
  learning: { label: "Learning", icon: "book" },
  events: { label: "Events", icon: "ticket" },
  culture: { label: "Festivals", icon: "sparkles" },
  volunteering: { label: "Volunteering", icon: "heart" },
};
const filterOrder = Object.keys(categoryFilters);
const filterRank = (slug: string) => {
  const index = filterOrder.indexOf(slug);
  return index < 0 ? filterOrder.length : index;
};
/** A sliding row of category pills. An empty `selected` means All. */
export function PlanCategoryFilter({
  categories,
  selected,
  onSelect,
  inset,
}: {
  categories: PlanCategory[];
  selected: string;
  onSelect: (slug: string) => void;
  /** Page padding, so the row can scroll to the screen edges. */
  inset: number;
}) {
  const options = [
    { slug: "", label: "All", name: "All categories", icon: undefined },
    // An order set by an admin wins over the default one.
    ...[...categories]
      .sort(
        (a, b) =>
          (a.displayOrder ?? 0) - (b.displayOrder ?? 0) ||
          filterRank(a.slug) - filterRank(b.slug),
      )
      .map((category) => ({
        slug: category.slug,
        label: categoryFilters[category.slug]?.label ?? category.name,
        name: category.name,
        icon: categoryFilters[category.slug]?.icon ?? ("sparkles" as const),
      })),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -inset, marginBottom: 18 }}
      contentContainerStyle={{ gap: 10, paddingHorizontal: inset }}
    >
      {options.map((option) => {
        const active = option.slug === selected;
        return (
          <Pressable
            key={option.slug || "all"}
            accessibilityRole="button"
            accessibilityLabel={option.name}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(option.slug)}
            style={({ pressed }) => [
              s.filter,
              active && { backgroundColor: c.teal, borderColor: c.teal },
              pressed && { opacity: 0.75 },
            ]}
          >
            {!!option.icon && (
              <Ionicons
                name={option.icon}
                size={17}
                color={active ? c.white : c.charcoal}
              />
            )}
            <Text style={[s.filterText, active && { color: c.white }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
export function SectionHeader({
  title,
  subtitle,
  action,
  onAction,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.section}>
      <View style={{ flex: 1 }}>
        <Text style={[text.title, { fontSize: 20 }]}>{title}</Text>
        {!!subtitle && (
          <Text style={[text.muted, { fontSize: 12, marginTop: 2 }]}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!action && onAction && (
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={onAction}
          style={({ pressed }) => [
            s.sectionAction,
            pressed && { opacity: 0.6 },
          ]}
        >
          <Text style={{ color: c.teal, fontSize: 12, fontWeight: "600" }}>
            {action}
          </Text>
          <Ionicons name="chevron-forward" size={13} color={c.teal} />
        </Pressable>
      )}
    </View>
  );
}
export function PlanChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        s.chip,
        selected && { backgroundColor: c.teal, borderColor: c.teal },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: "600",
          color: selected ? c.white : c.teal,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function PlanSearch({
  value,
  onChangeText,
  placeholder = "Search activities or categories...",
  filter,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  /** Adds a filter button beside the box. `count` is the filters in use. */
  filter?: { open: boolean; count: number; onPress: () => void };
}) {
  const highlighted = !!filter && (filter.open || filter.count > 0);
  const box = (
    <View style={[s.search, !!filter && { flex: 1, marginVertical: 0 }]}>
      <Ionicons name="search-outline" size={19} color={c.teal} />
      <TextInput
        accessibilityLabel="Search plans"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={{ flex: 1, minHeight: 48, color: c.charcoal, fontSize: 13 }}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={12}
          onPress={() => onChangeText("")}
        >
          <Ionicons name="close-circle" size={20} color={c.muted} />
        </Pressable>
      )}
    </View>
  );
  if (!filter) return box;
  return (
    <View style={s.searchRow}>
      {box}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          filter.count ? `Filter plans, ${filter.count} active` : "Filter plans"
        }
        accessibilityState={{ expanded: filter.open }}
        onPress={filter.onPress}
        style={({ pressed }) => [
          s.filterButton,
          highlighted && { backgroundColor: c.teal, borderColor: c.teal },
          pressed && { opacity: 0.75 },
        ]}
      >
        <Ionicons
          name="options-outline"
          size={22}
          color={highlighted ? c.white : c.teal}
        />
        {filter.count > 0 && (
          <View style={s.filterCount}>
            <Text style={s.filterCountText}>{filter.count}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}
export function planStatus(plan: PlanRecord) {
  if (plan.publicationStatus === "paused")
    return { label: "Not published", color: c.muted };
  if (plan.ownerState === "successful")
    return { label: "Plan successful", color: c.coralBright };
  if (plan.ownerState === "paused") return { label: "Paused", color: c.teal };
  if (plan.ownerState === "closed")
    return { label: "Closed · Reschedule to reopen", color: c.muted };
  if (plan.ownerState === "expired")
    return { label: "Expired · Reschedule to reopen", color: c.muted };
  if (plan.expired)
    return { label: "Past plan · Reschedule to reopen", color: c.muted };
  if (plan.interestStatus === "accepted")
    return { label: "Accepted", color: c.green };
  if (plan.interestStatus === "pending")
    return { label: "Request sent", color: c.coral };
  if (plan.availability === "full")
    return { label: "Activity full", color: c.muted };
  if (plan.placesLeft != null && plan.activityType === "group")
    return { label: `${plan.placesLeft} places open`, color: c.green };
  return { label: "Open to company", color: c.green };
}
function planWhen(startsAt: string) {
  const date = new Date(startsAt);
  const now = new Date();
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  const dayDiff = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86400000,
  );
  if (dayDiff === 0) return `Today, ${time}`;
  if (dayDiff === 1) return `Tomorrow, ${time}`;
  return `${date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  })}, ${time}`;
}
export const PeoplePlanCard = memo(function PeoplePlanCard({
  plan,
  bleed = false,
}: {
  plan: PlanRecord;
  bleed?: boolean;
}) {
  const save = useSavePlan();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const status = planStatus(plan);
  const group = plan.activityType === "group";
  const when = plan.recurring && plan.category === "commute" ? "Repeats weekly" : `${planWhen(plan.startsAt)}${plan.recurring ? " \u00b7 Recurring" : ""}`;
  // Plans happening today or tomorrow stand out from the rest.
  const soon = /^(Today|Tomorrow)/.test(when);
  const topic = categoryFilters[plan.category];
  // Joined participants are counted separately from the organiser.
  const others = Math.max(0, plan.joinedCount ?? 0);
  return (
    <View style={{ flex: 1, marginBottom: bleed ? 0 : 16 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${plan.title} by ${plan.creator.name}`}
        accessibilityHint={`Plan type: ${planTypeLabels[plan.type]}`}
        onPress={() => router.push(`/activity?id=${plan._id}`)}
        style={({ pressed }) => [
          card,
          s.plan,
          bleed && s.planBleed,
          pressed && { transform: [{ scale: 0.99 }], opacity: 0.9 },
        ]}
      >
        <View style={s.head}>
          <MemberPhoto id={plan.creator.photoId ?? undefined} style={s.photo} />
          <View style={s.who}>
            <View style={s.nameRow}>
              <Text numberOfLines={1} style={s.name}>
                {plan.creator.name}
                {plan.creator.age ? `, ${plan.creator.age}` : ""}
              </Text>
              {plan.creator.identityVerified && (
                <Ionicons name="checkmark-circle" size={16} color="#1597F5" />
              )}
            </View>
            <View style={s.whenRow}>
              <Ionicons
                name="time-outline"
                size={14}
                color={soon ? c.coralBright : c.muted}
              />
              <Text
                numberOfLines={1}
                style={[
                  s.when,
                  soon && { color: c.coralBright, fontWeight: "700" },
                ]}
              >
                {when}
              </Text>
            </View>
          </View>
          {!plan.privatePlan && <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Share ${plan.title}`}
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation();
              setError("");
              void sharePlan(plan).catch(() => setError("Unable to share this plan. Please try again."));
            }}
            style={s.save}
          ><Ionicons name="share-social-outline" size={18} color={c.teal} /></Pressable>}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={plan.saved ? "Unsave plan" : "Save plan"}
            disabled={busy}
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation();
              setBusy(true);
              setError("");
              void save(plan)
                .catch((e: Error) => setError(e.message))
                .finally(() => setBusy(false));
            }}
            style={[s.save, plan.saved && { backgroundColor: "#FDE3DE" }]}
          >
            <Ionicons
              name={plan.saved ? "bookmark" : "bookmark-outline"}
              size={18}
              color={plan.saved ? c.coral : c.teal}
            />
          </Pressable>
        </View>
        <Text numberOfLines={2} style={s.title}>
          {plan.title}
        </Text>
        <View style={s.chips}>
          {!!topic && (
            <View style={[s.chip2, { backgroundColor: c.soft }]}>
              <Ionicons name={topic.icon} size={13} color={c.coralBright} />
              <Text style={s.chipText}>{topic.label}</Text>
            </View>
          )}
          <PlanTypeBadge type={plan.type} />
          <View style={s.chip2}>
            <Ionicons
              name={group ? "people-outline" : "person-outline"}
              size={13}
              color={c.charcoal}
            />
            <Text style={s.chipText}>{group ? "Group" : "1:1"}</Text>
          </View>
          {!!plan.zone && (
            <View style={[s.chip2, { flexShrink: 1 }]}>
              <Ionicons name="location-outline" size={13} color={c.charcoal} />
              <Text style={[s.chipText, { flexShrink: 1 }]} numberOfLines={1}>
                {plan.zone}
              </Text>
            </View>
          )}
        </View>
        {group && (
          <View style={s.joined}>
            {!!plan.joinedPhotos?.length && (
              <View style={{ flexDirection: "row" }}>
                {plan.joinedPhotos.map((photo, index) => (
                  <MemberPhoto
                    key={photo}
                    id={photo}
                    resizeMode="cover"
                    style={[
                      s.face,
                      { marginLeft: index === 0 ? 0 : -10, zIndex: 3 - index },
                    ]}
                  />
                ))}
              </View>
            )}
            <Text numberOfLines={1} style={s.joinedText}>
              {others > 0
                ? `${others} ${others === 1 ? "person" : "people"} joined`
                : "Be the first to join"}
            </Text>
          </View>
        )}
        <View style={s.footer}>
          <View style={s.statusRow}>
            <View style={[s.dot, { backgroundColor: status.color }]} />
            <Text numberOfLines={1} style={[s.status, { color: status.color }]}>
              {status.label}
            </Text>
          </View>
          <View style={s.arrow}>
            <Ionicons name="arrow-forward" size={15} color={c.teal} />
          </View>
        </View>
      </Pressable>
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={{ color: "#BA4034", marginTop: 5 }}
        >
          {error}
        </Text>
      )}
    </View>
  );
});
export function PlanSkeleton({ categories = false }: { categories?: boolean }) {
  return (
    <View
      accessibilityLabel="Loading plans"
      style={{ gap: 14, marginVertical: 10 }}
    >
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            height: categories ? 165 : 220,
            borderRadius: 20,
            backgroundColor: c.soft,
            borderWidth: 1,
            borderColor: c.line,
            padding: 18,
          }}
        >
          <View
            style={{
              width: categories ? "100%" : 62,
              height: 62,
              borderRadius: 18,
              backgroundColor: c.line,
            }}
          />
          <View
            style={{
              width: "65%",
              height: 14,
              marginTop: 18,
              borderRadius: 7,
              backgroundColor: c.line,
            }}
          />
        </View>
      ))}
    </View>
  );
}
const s = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: c.white,
    borderRadius: 16,
    paddingHorizontal: 15,
    marginVertical: 18,
    borderWidth: 1,
    borderColor: c.line,
    ...shadow,
    shadowOpacity: 0.05,
  },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 44,
    minWidth: 60,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  filterText: { fontSize: 14, fontWeight: "600", color: c.charcoal },
  searchRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
    marginVertical: 18,
  },
  filterButton: {
    width: 52,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  filterCount: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.coralBright,
  },
  filterCountText: { color: c.white, fontSize: 11, fontWeight: "700" },
  section: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  sectionAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingBottom: 2,
  },
  chip: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  plan: { flex: 1, padding: 16, borderRadius: 22 },
  planBleed: {
    paddingHorizontal: 14,
    borderRadius: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  photo: { width: 54, height: 54, borderRadius: 18 },
  who: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: "700",
    color: c.charcoal,
  },
  whenRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  when: { flexShrink: 1, fontSize: 13, color: c.muted },
  save: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.soft,
  },
  title: {
    marginTop: 14,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    letterSpacing: -0.2,
    color: c.charcoal,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 12,
  },
  chip2: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#F1EEEB",
  },
  chipText: { fontSize: 11, fontWeight: "600", color: c.charcoal },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  joined: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
  },
  face: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#FFFDF9",
    backgroundColor: c.soft,
    overflow: "hidden",
  },
  joinedText: { flexShrink: 1, fontSize: 13, color: c.charcoal },
  statusRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  arrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.soft,
  },
  status: { flexShrink: 1, fontSize: 13, fontWeight: "600" },
});
