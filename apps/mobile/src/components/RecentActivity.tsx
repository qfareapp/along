import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { MemberPhoto } from "./DiscoveryCard";
import { colors as c } from "../theme";
import type { Moment } from "../services/social";

export type RecentPlan = {
  id: string;
  title: string;
  category: string;
  zone: string;
  startsAt: string;
};
export type RecentItem =
  | { kind: "moment"; id: string; at: string; moment: Moment }
  | {
      kind: "plan_created" | "plan_joined";
      id: string;
      at: string;
      plan: RecentPlan;
    };

const themes = {
  teal: ["#174F54", "#326B69"],
  coral: ["#BD5048", "#F47768"],
  peach: ["#8E523C", "#C27D57"],
  night: ["#27343B", "#55586A"],
} as const;
const ago = (value: string) => {
  const minutes = Math.max(
    1,
    Math.round((Date.now() - +new Date(value)) / 60000),
  );
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.round(minutes / 60)}h ago`;
};
const when = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

/** Small swipeable cards of what a member did in the last 24 hours. */
export function RecentActivity({
  items,
  name,
  authorId,
  photoId,
}: {
  items: RecentItem[];
  name: string;
  authorId?: string;
  photoId?: string | null;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <Ionicons name="flash-outline" size={18} color={c.coralBright} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Lately on Along</Text>
          <Text style={styles.sub}>
            What {name} has been up to in the past 24 hours
          </Text>
        </View>
        {items.length > 0 && <Text style={styles.count}>{items.length}</Text>}
      </View>
      {!items.length ? (
        <View style={styles.empty}>
          <Ionicons name="moon-outline" size={22} color={c.muted} />
          <Text style={styles.emptyTitle}>No activities to show</Text>
          <Text style={styles.emptyText}>
            Moments, plans and events from the last 24 hours will appear here.
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityLabel={`${name}'s activity in the last 24 hours`}
          style={{ marginHorizontal: -22 }}
          contentContainerStyle={{ gap: 12, paddingHorizontal: 22 }}
        >
          {items.map((item) =>
            item.kind === "moment" ? (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${name} shared a Moment ${ago(item.at)}. Open`}
                onPress={() =>
                  router.push(
                    `/moment?id=${item.moment.id}&author=${authorId ?? item.moment.author.id}`,
                  )
                }
                style={({ pressed }) => [
                  styles.card,
                  pressed && { opacity: 0.85 },
                ]}
              >
                {item.moment.type === "photo" && item.moment.mediaPath ? (
                  <MemberPhoto
                    path={item.moment.mediaPath}
                    resizeMode="cover"
                    style={StyleSheet.absoluteFill}
                  />
                ) : (
                  <LinearGradient
                    colors={themes[item.moment.theme] ?? themes.teal}
                    style={[StyleSheet.absoluteFill, styles.textMoment]}
                  >
                    <Text numberOfLines={5} style={styles.momentText}>
                      {item.moment.text}
                    </Text>
                  </LinearGradient>
                )}
                <LinearGradient
                  pointerEvents="none"
                  colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.65)"]}
                  style={styles.scrim}
                />
                <View style={styles.who}>
                  <MemberPhoto
                    id={photoId ?? item.moment.author.photoId ?? undefined}
                    resizeMode="cover"
                    style={styles.whoPhoto}
                  />
                  <Text numberOfLines={1} style={styles.whoName}>
                    {name}
                  </Text>
                </View>
                {(item.moment.mediaPaths?.length ?? 0) > 1 && (
                  <View style={styles.multi}>
                    <Ionicons name="copy-outline" size={13} color="#FFFFFF" />
                  </View>
                )}
                <View style={styles.cardFoot}>
                  <Text style={styles.kindLight}>
                    <Ionicons name="sparkles" size={11} color="#FFFFFF" />{" "}
                    Moment
                  </Text>
                  <Text numberOfLines={1} style={styles.footTime}>
                    {ago(item.at)}
                  </Text>
                </View>
              </Pressable>
            ) : (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${name} ${item.kind === "plan_created" ? "created" : "joined"} ${item.plan.title}. Open plan`}
                onPress={() => router.push(`/activity?id=${item.plan.id}`)}
                style={({ pressed }) => [
                  styles.card,
                  styles.planCard,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.planWho}>
                  <MemberPhoto
                    id={photoId ?? undefined}
                    resizeMode="cover"
                    style={styles.whoPhoto}
                  />
                  <Text numberOfLines={1} style={styles.planWhoName}>
                    {name}
                  </Text>
                </View>
                <View style={styles.planBadge}>
                  <Ionicons
                    name={
                      item.kind === "plan_created"
                        ? "add-circle-outline"
                        : "people-outline"
                    }
                    size={14}
                    color={c.coralBright}
                  />
                  <Text style={styles.planBadgeText}>
                    {item.kind === "plan_created"
                      ? "Created a plan"
                      : "Joined a plan"}
                  </Text>
                </View>
                <Text numberOfLines={3} style={styles.planTitle}>
                  {item.plan.title}
                </Text>
                <View style={{ flex: 1 }} />
                <Text numberOfLines={2} style={styles.planMeta}>
                  {item.plan.zone} · {when(item.plan.startsAt)}
                </Text>
                <Text style={styles.planTime}>{ago(item.at)}</Text>
              </Pressable>
            ),
          )}
        </ScrollView>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 17, fontWeight: "700", color: c.charcoal },
  sub: { fontSize: 12, color: c.muted, marginTop: 1 },
  empty: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 22,
    paddingHorizontal: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.line,
    backgroundColor: c.white,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: c.charcoal },
  emptyText: { fontSize: 12, color: c.muted, textAlign: "center" },
  count: {
    minWidth: 24,
    paddingHorizontal: 7,
    height: 22,
    borderRadius: 11,
    textAlign: "center",
    lineHeight: 22,
    fontSize: 12,
    fontWeight: "700",
    color: c.teal,
    backgroundColor: c.soft,
    overflow: "hidden",
  },
  card: {
    width: 156,
    height: 236,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: c.soft,
  },
  textMoment: { alignItems: "center", justifyContent: "center", padding: 14 },
  momentText: {
    color: "#FFF8F2",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 22,
  },
  who: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 3,
    paddingRight: 9,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  whoPhoto: { width: 24, height: 24, borderRadius: 12 },
  whoName: { flexShrink: 1, color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  planWho: { flexDirection: "row", alignItems: "center", gap: 7 },
  planWhoName: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "700",
    color: c.charcoal,
  },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: 70 },
  multi: {
    position: "absolute",
    top: 8,
    right: 8,
    padding: 5,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  cardFoot: { position: "absolute", left: 10, right: 10, bottom: 9, gap: 1 },
  kindLight: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  footTime: { color: "#FFFFFFCC", fontSize: 11 },
  planCard: {
    padding: 13,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    gap: 8,
    paddingBottom: 14,
  },
  planBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "#FFE9E1",
  },
  planBadgeText: { fontSize: 11, fontWeight: "700", color: c.coralBright },
  planTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: c.charcoal,
    lineHeight: 20,
  },
  planMeta: { fontSize: 12, color: c.muted },
  planTime: { fontSize: 11, color: c.muted, fontWeight: "600" },
});
