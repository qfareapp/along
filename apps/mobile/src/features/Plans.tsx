import React, { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import {
  Button,
  DemoNotice,
  Empty,
  Header,
  IconButton,
  Notice,
  Screen,
  card,
  text,
} from "../components/ui";
import { demoMode } from "../services/api";
import { useCompletion } from "../services/onboarding";
import {
  type PlanCategory,
  type PlanRecord,
  useDebounced,
  usePlanCategories,
  usePlanFeed,
  useLegacyPlanSaves,
} from "../services/plans";
import { NotificationBell } from "./ActivityNotifications";
import {
  PeoplePlanCard,
  PlanCategoryFilter,
  PlanChip,
  PlanSearch,
  PlanSkeleton,
  SectionHeader,
} from "./PlanComponents";
import { categories as previewCategories, assets, type Plan } from "./data";
import { useAlong } from "../store/useAlong";
import { colors as c } from "../theme";
import { isVisiblePlan, useVisibilityClock } from "../services/eventVisibility";
import { useAppLayout } from "../components/layout";
export type RemotePlan = PlanRecord;
const dateFilters = [
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "weekend", label: "This Weekend" },
  { value: "month", label: "This Month" },
];
const kindFilters = [
  { value: "one_on_one", label: "One-on-One" },
  { value: "group", label: "Group Plan" },
];
export function mapPlan(p: RemotePlan): Plan {
  return {
    id: p._id,
    title: p.title,
    category: p.category,
    zone: p.zone,
    time: new Date(p.startsAt).toLocaleString(),
    description: p.description ?? p.highlight,
    creator: p.creator.name,
    creatorId: p.creator._id,
    creatorPhotoId: p.creator.photoId,
    creatorVerified: p.creator.identityVerified,
    creatorOccupation: p.creator.occupation,
    type: p.type,
    audience: p.audience ?? undefined,
    need: "Open to company",
    people: 0,
    image: assets.coffee,
  };
}
export default function Plans() {
  const layout = useAppLayout();
  const now = useVisibilityClock();
  useLegacyPlanSaves();
  const completion = useCompletion();
  const params = useLocalSearchParams<{ saved?: string; category?: string }>();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [near, setNear] = useState(false);
  const [date, setDate] = useState("any");
  const [kind, setKind] = useState("any");
  const filterCount =
    Number(near) + Number(date !== "any") + Number(kind !== "any");
  const clearFilters = () => {
    setNear(false);
    setDate("any");
    setKind("any");
  };
  const q = useDebounced(search);
  const categories = usePlanCategories();
  const feed = usePlanFeed({
    ...(selected ? { category: selected } : {}),
    q,
    sort: "recommended",
    limit: "20",
    when: date,
    nearby: String(near),
    kind,
  });
  const preview = useAlong();
  const [refreshing, setRefreshing] = useState(false);
  if (params.saved === "true") return <PlanListing saved />;
  if (params.category) return <PlanListing category={params.category} />;
  if (!demoMode && !completion.data?.activated)
    return (
      <Screen>
        <Header title="Explore Plans" />
        <Notice>
          {completion.error?.message ??
            "Complete your profile to connect with people."}
        </Notice>
        {completion.isPending ? (
          <ActivityIndicator color={c.teal} />
        ) : (
          <Button
            onPress={() =>
              completion.error
                ? void completion.refetch()
                : router.push(
                    completion.data?.checks.quickStart
                      ? "/profile-unlock"
                      : "/onboarding",
                  )
            }
          >
            {completion.error ? "Retry" : "Complete Profile"}
          </Button>
        )}
      </Screen>
    );
  const values: PlanCategory[] = demoMode
    ? previewCategories.map((cat) => ({
        _id: cat.id,
        slug: cat.id,
        name: cat.name.replace(/\n/g, " "),
        liveCount: preview.plans.filter(
          (p) => p.category === cat.id && (p.ownerState ?? "live") === "live",
        ).length,
      }))
    : (categories.data ?? []);
  const plans = (feed.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (plan) => isVisiblePlan(plan, now),
  );
  const category = values.find((cat) => cat.slug === selected);
  const total = feed.data?.pages[0]?.total ?? 0;
  // Paused or past plans of your own are managed on the category page.
  const manage = category?.ownManagedCount
    ? `${category.ownManagedCount} of yours \u00b7 Manage`
    : category?.ownPastCount
      ? `${category.ownPastCount} earlier \u00b7 Manage`
      : "";
  return (
    <Screen scroll={false} width="wide">
      <FlatList
        key={`explore-${layout.planColumns}`}
        data={plans}
        numColumns={layout.planColumns}
        columnWrapperStyle={layout.planColumns > 1 ? { gap: 16 } : undefined}
        keyExtractor={(plan) => plan._id}
        contentContainerStyle={{ padding: layout.padding, paddingBottom: 96 }}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void Promise.all([categories.refetch(), feed.refetch()]).finally(() =>
            setRefreshing(false),
          );
        }}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage)
            void feed.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <View style={{ flex: 1, maxWidth: `${100 / layout.planColumns}%` }}>
            <PeoplePlanCard plan={item} />
          </View>
        )}
        ListHeaderComponent={
          <>
            <Header
              title="Explore Plans"
              subtitle={completion.data?.profile.city ?? "Your neighbourhood"}
              right={
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <NotificationBell />
                  <IconButton
                    icon="bookmark-outline"
                    label="Saved Plans"
                    onPress={() => router.push("/plans/saved")}
                  />
                </View>
              }
            />
            {process.env.EXPO_PUBLIC_EXPERIENCES_ENABLED === "true" && (
              <LinearGradient
                colors={["#1A6065", c.tealDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.hero}
              >
                <View style={[s.heroBlob, { top: -40, right: -30 }]} />
                <View
                  style={[
                    s.heroBlob,
                    {
                      bottom: -55,
                      right: 60,
                      width: 110,
                      height: 110,
                      backgroundColor: "rgba(244,119,104,0.35)",
                    },
                  ]}
                />
                <Text style={s.heroEyebrow}>EXPERIENCES</Text>
                <Text style={s.heroTitle}>
                  Plans worth{"\n"}dressing up for.
                </Text>
                <Text style={s.heroBody}>
                  Travel, sports, dining and more. New experiences are coming
                  soon.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Explore experiences"
                  onPress={() => router.push("/experiences")}
                  style={({ pressed }) => [
                    s.heroCta,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text
                    style={{ color: c.white, fontWeight: "700", fontSize: 13 }}
                  >
                    Explore experiences
                  </Text>
                  <Ionicons name="arrow-forward" size={15} color={c.white} />
                </Pressable>
              </LinearGradient>
            )}
            <PlanSearch
              value={search}
              onChangeText={setSearch}
              filter={{
                open: filtersOpen,
                count: filterCount,
                onPress: () => setFiltersOpen(!filtersOpen),
              }}
            />
            {filtersOpen && (
              <View style={[card, s.filters]}>
                <View style={s.filtersHead}>
                  <Text style={text.label}>Filter by</Text>
                  {filterCount > 0 && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear filters"
                      hitSlop={12}
                      onPress={clearFilters}
                    >
                      <Text style={s.clear}>Clear</Text>
                    </Pressable>
                  )}
                </View>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  <PlanChip
                    label="Nearby"
                    selected={near}
                    onPress={() => setNear(!near)}
                  />
                  {dateFilters.map((option) => (
                    <PlanChip
                      key={option.value}
                      label={option.label}
                      selected={date === option.value}
                      onPress={() =>
                        setDate(date === option.value ? "any" : option.value)
                      }
                    />
                  ))}
                </View>
                <Text style={text.label}>Plan type</Text>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  {kindFilters.map((option) => (
                    <PlanChip
                      key={option.value}
                      label={option.label}
                      selected={kind === option.value}
                      onPress={() =>
                        setKind(kind === option.value ? "any" : option.value)
                      }
                    />
                  ))}
                </View>
              </View>
            )}
            <PlanCategoryFilter
              categories={values}
              selected={selected}
              onSelect={setSelected}
              inset={layout.padding}
            />
            {categories.error && (
              <Empty
                title="Couldn't load categories. Please try again."
                description={categories.error.message}
              >
                <Button onPress={() => void categories.refetch()}>Retry</Button>
              </Empty>
            )}
            <SectionHeader
              title={
                category?.name ??
                (q
                  ? "Matching plans"
                  : filterCount
                    ? "Filtered plans"
                    : "For You")
              }
              subtitle={
                q || selected || filterCount
                  ? feed.data
                    ? `${total} ${total === 1 ? "plan" : "plans"} found`
                    : undefined
                  : "Shared interests. New beginnings."
              }
              action={manage}
              onAction={() => router.push(`/plans/category/${selected}`)}
            />
            {!demoMode && feed.isLoading && <PlanSkeleton />}
            {feed.error && (
              <Empty
                title="Couldn't load plans. Please try again."
                description={feed.error.message}
              >
                <Button onPress={() => void feed.refetch()}>Retry</Button>
                {/* Nearby needs a saved location, so offer a way back. */}
                {near && (
                  <Button variant="outline" onPress={() => setNear(false)}>
                    Turn off Nearby
                  </Button>
                )}
              </Empty>
            )}
          </>
        }
        ListEmptyComponent={
          (demoMode || !feed.isLoading) && !feed.error ? (
            <Empty
              description={
                filterCount
                  ? "Try a different filter, or clear it to see more."
                  : "Start with something you'd love to do."
              }
              title={
                q
                  ? "No plans match your search. Try another activity."
                  : filterCount
                    ? "No plans match these filters."
                    : selected
                      ? "No plans here yet. Why not start one?"
                      : "Your next shared plan starts here."
              }
            >
              {filterCount > 0 && (
                <Button variant="outline" onPress={clearFilters}>
                  Clear filters
                </Button>
              )}
              <Button
                onPress={() =>
                  router.push(
                    selected
                      ? `/create?category=${encodeURIComponent(selected)}`
                      : "/create",
                  )
                }
              >
                Create a Plan
              </Button>
            </Empty>
          ) : undefined
        }
        ListFooterComponent={
          <>
            {feed.isFetchingNextPage ? (
              <ActivityIndicator color={c.teal} />
            ) : (
              feed.hasNextPage && (
                <Button
                  variant="outline"
                  onPress={() => void feed.fetchNextPage()}
                >
                  Load more plans
                </Button>
              )
            )}
            <DemoNotice />
          </>
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Make a plan"
        onPress={() => router.push("/create")}
        style={({ pressed }) => [
          s.startFab,
          { right: layout.padding },
          pressed && { transform: [{ scale: 0.96 }] },
        ]}
      >
        <Ionicons name="add" size={24} color={c.white} />
        <Text style={s.startFabText}>Make a plan</Text>
      </Pressable>
    </Screen>
  );
}

export function PlanListing({
  category,
  saved = false,
}: {
  category?: string;
  saved?: boolean;
}) {
  const layout = useAppLayout();
  const now = useVisibilityClock();
  const categories = usePlanCategories();
  const completion = useCompletion();
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [sort, setSort] = useState("soon"),
    [when, setWhen] = useState("any"),
    [kind, setKind] = useState("any"),
    [nearby, setNearby] = useState(false),
    [filters, setFilters] = useState(false),
    [mine, setMine] = useState(false);
  const feed = usePlanFeed({
    ...(category ? { category } : {}),
    q,
    sort,
    when,
    kind,
    nearby: String(nearby),
    saved: String(saved),
    owner: String(mine),
  });
  const allPlans = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const data = mine
    ? allPlans
    : allPlans.filter((plan) => isVisiblePlan(plan, now));
  const cat = categories.data?.find((cat) => cat.slug === category);
  const [refreshing, setRefreshing] = useState(false);
  const chips = [
    {
      label: "Your plans",
      selected: mine,
      press: () => {
        setMine(!mine);
        setWhen("any");
        setKind("any");
        setNearby(false);
      },
    },
    {
      label: "For You",
      selected: sort === "recommended",
      press: () => setSort("recommended"),
    },
    { label: "Soon", selected: sort === "soon", press: () => setSort("soon") },
    { label: "Nearby", selected: nearby, press: () => setNearby(!nearby) },
    {
      label: "Today",
      selected: when === "today",
      press: () => setWhen(when === "today" ? "any" : "today"),
    },
    {
      label: "This Weekend",
      selected: when === "weekend",
      press: () => setWhen(when === "weekend" ? "any" : "weekend"),
    },
    {
      label: "One-on-One",
      selected: kind === "one_on_one",
      press: () => setKind(kind === "one_on_one" ? "any" : "one_on_one"),
    },
    {
      label: "Group",
      selected: kind === "group",
      press: () => setKind(kind === "group" ? "any" : "group"),
    },
  ];
  return (
    <Screen scroll={false} width="wide">
      <FlatList
        key={`plans-${layout.planColumns}`}
        numColumns={layout.planColumns}
        columnWrapperStyle={layout.planColumns > 1 ? { gap: 16 } : undefined}
        data={data}
        keyExtractor={(plan) => plan._id}
        contentContainerStyle={{ padding: layout.padding, paddingBottom: 40 }}
        renderItem={({ item }) => (
          <View style={{ flex: 1, maxWidth: `${100 / layout.planColumns}%` }}>
            <PeoplePlanCard plan={item} />
          </View>
        )}
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void feed.refetch().finally(() => setRefreshing(false));
        }}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage)
            void feed.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <>
            <Header
              back
              title={saved ? "Saved Plans" : (cat?.name ?? "People & Plans")}
              subtitle={
                mine
                  ? "Your live, paused, successful and earlier plans"
                  : `${feed.data?.pages[0]?.total ?? 0} plans around ${completion.data?.profile.city ?? "you"}`
              }
              right={
                <IconButton
                  icon="options-outline"
                  label="Plan filters"
                  onPress={() => setFilters(!filters)}
                />
              }
            />
            <PlanSearch
              value={search}
              onChangeText={setSearch}
              placeholder="Search this collection..."
            />
            {!mine && !!cat?.ownManagedCount ? (
              <Notice>
                Some of your plans are paused, successful or have earlier dates.
                Choose Your plans to manage them.
              </Notice>
            ) : (
              !mine &&
              !!cat?.ownPastCount && (
                <Notice>
                  {cat.ownPastCount} of your plans in this category have an
                  earlier date. Choose Your plans to view or reschedule them.
                </Notice>
              )
            )}
            {filters && (
              <View style={[card, s.filters]}>
                <Text style={text.label}>Sort plans</Text>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  {[
                    ["recommended", "Recommended"],
                    ["soon", "Soonest"],
                    ["nearest", "Nearest area"],
                    ["newest", "Newest"],
                  ].map(([key, label]) => (
                    <PlanChip
                      key={key}
                      label={label}
                      selected={sort === key}
                      onPress={() => setSort(key)}
                    />
                  ))}
                </View>
              </View>
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -layout.padding, marginBottom: 18 }}
              contentContainerStyle={{
                gap: 8,
                paddingHorizontal: layout.padding,
              }}
            >
              {chips.map((chip) => (
                <PlanChip
                  key={chip.label}
                  label={chip.label}
                  selected={chip.selected}
                  onPress={chip.press}
                />
              ))}
            </ScrollView>
            {feed.isLoading && <PlanSkeleton />}
            {feed.error && (
              <Empty
                title="Couldn't load plans. Please try again."
                description={feed.error.message}
              >
                <Button onPress={() => void feed.refetch()}>Retry</Button>
              </Empty>
            )}
          </>
        }
        ListEmptyComponent={
          !feed.isLoading && !feed.error ? (
            <Empty
              title={
                q
                  ? "No plans match your search. Try another activity."
                  : saved
                    ? "Keep a little possibility for later."
                    : "No plans here yet. Why not start one?"
              }
              description={
                saved
                  ? "Tap the bookmark on a plan to save it here."
                  : "Start with something you'd love to do."
              }
            >
              <Button
                onPress={() =>
                  router.push(
                    category
                      ? `/create?category=${encodeURIComponent(category)}`
                      : "/create",
                  )
                }
              >
                Create a Plan
              </Button>
            </Empty>
          ) : undefined
        }
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <ActivityIndicator color={c.teal} />
          ) : feed.hasNextPage ? (
            <Button variant="outline" onPress={() => void feed.fetchNextPage()}>
              Load more plans
            </Button>
          ) : undefined
        }
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: {
    marginTop: 8,
    padding: 22,
    borderRadius: 26,
    overflow: "hidden",
  },
  heroBlob: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  heroEyebrow: {
    color: c.peach,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  heroTitle: {
    color: c.white,
    fontSize: 27,
    lineHeight: 33,
    fontWeight: "700",
    letterSpacing: -0.7,
    marginTop: 8,
  },
  heroBody: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    maxWidth: 300,
  },
  heroCta: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: 18,
    paddingHorizontal: 16,
    minHeight: 40,
    borderRadius: 20,
    backgroundColor: c.coral,
  },
  startFab: {
    position: "absolute",
    bottom: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 54,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: 27,
    backgroundColor: c.coral,
    shadowColor: "#BD5048",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  startFabText: { color: c.white, fontWeight: "800", fontSize: 15 },
  filters: { gap: 12, padding: 16, marginBottom: 14 },
  filtersHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  clear: { color: c.coralBright, fontSize: 13, fontWeight: "700" },
});
