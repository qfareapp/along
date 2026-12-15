import React, { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MemberPhoto } from "../components/DiscoveryCard";
import { colors } from "../theme";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Field, Notice, text } from "../components/ui";
import { api } from "../services/api";
import DateTimeField from "../components/DateTimeField";
import { localDate, localTime } from "../components/dateTime";
import {
  EmptyState,
  Pill,
  PillButton,
  fmtFull,
  fmtRange,
  x,
} from "../components/ExperienceUI";

type Hangout = {
  organizerId: string;
  organizerName: string;
  organizerPhotoId: string | null;
  organizerVerified: boolean;
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  memberCount: number;
  own: boolean;
  status: string;
  chatId: string | null;
  members?: {
    id: string;
    name: string;
    photoId: string | null;
    verified: boolean;
    own: boolean;
  }[];
};
type Request = {
  id: string;
  userId: string;
  name: string;
  photoId: string | null;
};

function Avatar({ id, size }: { id: string | null; size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        backgroundColor: colors.soft,
      }}
    >
      <MemberPhoto id={id ?? undefined} style={{ width: size, height: size }} />
    </View>
  );
}
function Spots({ count, capacity }: { count: number; capacity: number }) {
  const left = Math.max(0, capacity - count);
  return (
    <View style={{ gap: 8 }}>
      <View style={h.rowBetween}>
        <View style={h.row}>
          <Ionicons name="people-outline" size={16} color={x.rust} />
          <Text style={text.label}>
            {count} of {capacity} members
          </Text>
        </View>
        <Text
          style={[
            text.muted,
            { fontWeight: "700", color: left === 0 ? x.rust : colors.green },
          ]}
        >
          {left === 0
            ? "Full"
            : `${left} ${left === 1 ? "spot" : "spots"} left`}
        </Text>
      </View>
      <View style={h.bar}>
        <View
          style={[
            h.barFill,
            {
              width: `${Math.min(100, (count / Math.max(1, capacity)) * 100)}%`,
              backgroundColor: left === 0 ? colors.muted : colors.coral,
            },
          ]}
        />
      </View>
    </View>
  );
}
function OwnerRequests({
  eventId,
  hangoutId,
}: {
  eventId: string;
  hangoutId: string;
}) {
  const client = useQueryClient(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const requests = useQuery({
    queryKey: ["hangout-requests", eventId, hangoutId],
    queryFn: () =>
      api<Request[]>(
        `/experience-redemptions/events/${eventId}/hangouts/${hangoutId}/requests`,
      ),
  });
  async function decide(id: string, action: "accept" | "decline") {
    setBusy(true);
    setError("");
    try {
      await api(
        `/experience-redemptions/events/${eventId}/hangouts/${hangoutId}/requests/${id}/${action}`,
        { method: "POST", body: "{}" },
      );
      await Promise.all([
        client.invalidateQueries({
          queryKey: ["hangout-requests", eventId, hangoutId],
        }),
        client.invalidateQueries({ queryKey: ["event-hangouts", eventId] }),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to accept request.");
    } finally {
      setBusy(false);
    }
  }
  if (!requests.data?.length && !error) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text style={h.sectionLabel}>Join requests</Text>
      {requests.data?.map((r) => (
        <View key={r.id} style={h.request}>
          <View style={h.row}>
            <Avatar id={r.photoId} size={46} />
            <View style={{ flex: 1 }}>
              <Text style={text.label} numberOfLines={1}>
                {r.name}
              </Text>
              <Text style={text.muted}>wants to join</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${r.name}'s profile`}
              onPress={() =>
                router.push({ pathname: "/person", params: { id: r.userId } })
              }
              hitSlop={8}
            >
              <Text style={h.link}>Profile</Text>
            </Pressable>
          </View>
          <View style={h.row}>
            <View style={{ flex: 1 }}>
              <PillButton
                variant="outline"
                label="Decline"
                disabled={busy}
                onPress={() => void decide(r.id, "decline")}
              />
            </View>
            <View style={{ flex: 1 }}>
              <PillButton
                label="Accept"
                icon="checkmark"
                disabled={busy}
                onPress={() => void decide(r.id, "accept")}
              />
            </View>
          </View>
        </View>
      ))}
      {error && <Notice>{error}</Notice>}
    </View>
  );
}
export default function EventHangouts({
  eventId,
  startsAt,
  endsAt,
  groupMin,
  groupMax,
}: {
  eventId: string;
  startsAt: string;
  endsAt: string;
  groupMin?: number;
  groupMax?: number;
}) {
  const client = useQueryClient(),
    [description, setDescription] = useState(""),
    [capacity, setCapacity] = useState(String(groupMin ?? 2)),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [startDate, setStartDate] = useState(localDate(new Date(startsAt))),
    [startTime, setStartTime] = useState(localTime(new Date(startsAt))),
    [endDate, setEndDate] = useState(localDate(new Date(endsAt))),
    [endTime, setEndTime] = useState(localTime(new Date(endsAt)));
  const [modal, setModal] = useState<"create" | "all" | string | null>(null);
  const root = `/experience-redemptions/events/${eventId}/hangouts`;
  const offer = useQuery({
    queryKey: ["event-offer", eventId],
    queryFn: () =>
      api<{ id: string; title: string }>(
        `/experience-redemptions/events/${eventId}/offer`,
      ),
    retry: false,
  });
  const hangouts = useQuery({
    queryKey: ["event-hangouts", eventId],
    queryFn: () => api<Hangout[]>(root),
    refetchOnMount: "always",
    refetchInterval: 15000,
  });
  async function run(path: string, body: unknown) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      setMessage(
        path.endsWith("/bookings/request")
          ? "Booking requested. The restaurant must confirm it."
          : "Hangout updated.",
      );
      if (path === root) setModal(null);
      await client.invalidateQueries({ queryKey: ["event-hangouts", eventId] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  }
  const ordered = [...(hangouts.data ?? [])].sort(
    (a, b) =>
      Number(b.own) - Number(a.own) ||
      Number(a.memberCount >= a.capacity) - Number(b.memberCount >= b.capacity),
  );
  const selected = ordered.find((h) => h.id === modal),
    belongs = ordered.some((h) => h.own || h.status === "accepted");
  const create = () => {
    const start = new Date(`${startDate}T${startTime}:00`),
      end = new Date(`${endDate}T${endTime}:00`);
    if (!Number.isFinite(+start) || !Number.isFinite(+end)) {
      setError("Choose a valid start and end time.");
      return;
    }
    void run(root, {
      description,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      capacity: Number(capacity),
    });
  };
  const sheetTitle =
    modal === "create"
      ? "Create a hangout"
      : modal === "all"
        ? "Hangout groups"
        : "";
  return (
    <View style={{ gap: 10 }}>
      <View style={h.rowBetween}>
        <Text style={[text.label, { fontSize: 15 }]}>
          <Ionicons
            name="people-circle-outline"
            size={16}
            color={colors.coralBright}
          />{" "}
          Hangout groups
        </Text>
        <Pressable
          onPress={() => setModal("all")}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={h.link}>View all</Text>
        </Pressable>
      </View>
      {error ? <Notice>{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {hangouts.error ? <Notice>{hangouts.error.message}</Notice> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 14, paddingVertical: 4 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create hangout"
          onPress={() => setModal("create")}
          style={h.story}
        >
          <View style={h.storyAdd}>
            <Ionicons name="add" size={28} color={colors.teal} />
          </View>
          <Text style={h.storyText}>Create</Text>
        </Pressable>
        {ordered.map((g) => (
          <Pressable
            key={g.id}
            onPress={() => setModal(g.id)}
            accessibilityRole="button"
            accessibilityLabel={`${g.organizerName}, ${g.memberCount} members`}
            style={h.story}
          >
            <View
              style={[
                h.storyRing,
                {
                  borderColor: g.own
                    ? colors.coral
                    : g.memberCount >= g.capacity
                      ? colors.line
                      : colors.teal,
                },
              ]}
            >
              <Avatar id={g.organizerPhotoId} size={52} />
            </View>
            <Text style={h.storyText}>
              <Ionicons name="people" size={11} color={colors.muted} />{" "}
              {g.memberCount}/{g.capacity}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Modal
        visible={modal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setModal(null)}
      >
        <View style={h.backdrop}>
          <Pressable
            style={{ flex: 1 }}
            accessibilityLabel="Close"
            onPress={() => setModal(null)}
          />
          <View style={h.sheet}>
            <View style={h.handle} />
            <View style={h.rowBetween}>
              <Text style={h.sheetTitle}>{sheetTitle}</Text>
              <Pressable
                onPress={() => setModal(null)}
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={10}
                style={h.close}
              >
                <Ionicons name="close" size={20} color={colors.charcoal} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 16, paddingBottom: 28 }}
            >
              {error ? <Notice>{error}</Notice> : null}
              {message ? <Notice>{message}</Notice> : null}
              {modal === "all" && (
                <>
                  {ordered.map((g) => (
                    <Pressable
                      key={g.id}
                      onPress={() => setModal(g.id)}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        h.listItem,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <View
                        style={[
                          h.storyRing,
                          {
                            borderColor: g.own ? colors.coral : colors.line,
                            width: 60,
                            height: 60,
                            borderRadius: 30,
                          },
                        ]}
                      >
                        <Avatar id={g.organizerPhotoId} size={52} />
                      </View>
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={text.label} numberOfLines={1}>
                          {g.organizerName}
                          {g.own ? " (you)" : ""}
                        </Text>
                        <Text style={text.muted} numberOfLines={1}>
                          {fmtFull(g.startsAt)}
                        </Text>
                        <Text
                          style={[
                            text.muted,
                            {
                              color:
                                g.memberCount >= g.capacity
                                  ? x.rust
                                  : colors.green,
                              fontWeight: "700",
                            },
                          ]}
                        >
                          {g.memberCount >= g.capacity
                            ? "Full"
                            : `${g.memberCount}/${g.capacity} members`}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={colors.muted}
                      />
                    </Pressable>
                  ))}
                  {ordered.length === 0 && (
                    <EmptyState
                      icon="people-outline"
                      title="No hangouts yet"
                      body="Create the first one and invite people from this event."
                    />
                  )}
                </>
              )}
              {modal === "create" &&
                (belongs ? (
                  <Notice>
                    Leave or close your current hangout before creating another.
                  </Notice>
                ) : (
                  <>
                    <Text style={text.muted}>
                      Choose a time within this event and how many people can
                      join.
                    </Text>
                    <DateTimeField
                      label="Start date"
                      mode="date"
                      value={startDate}
                      onChange={setStartDate}
                      minimumDate={localDate(new Date(startsAt))}
                      maximumDate={localDate(new Date(endsAt))}
                    />
                    <DateTimeField
                      label="Start time"
                      mode="time"
                      value={startTime}
                      onChange={setStartTime}
                    />
                    <DateTimeField
                      label="End date"
                      mode="date"
                      value={endDate}
                      onChange={setEndDate}
                      minimumDate={localDate(new Date(startsAt))}
                      maximumDate={localDate(new Date(endsAt))}
                    />
                    <DateTimeField
                      label="End time"
                      mode="time"
                      value={endTime}
                      onChange={setEndTime}
                    />
                    <Field
                      label="Introduction (optional)"
                      value={description}
                      onChangeText={setDescription}
                      maxLength={1500}
                    />
                    <Field
                      label={`Maximum members (${groupMin ?? 2}–${groupMax ?? 100})`}
                      value={capacity}
                      onChangeText={setCapacity}
                      keyboardType="number-pad"
                    />
                    <PillButton
                      label="Create hangout"
                      icon="add-circle-outline"
                      disabled={busy}
                      onPress={create}
                    />
                  </>
                ))}
              {selected && (
                <>
                  <View style={h.profile}>
                    <View style={h.profileRing}>
                      <Avatar id={selected.organizerPhotoId} size={88} />
                    </View>
                    <View style={h.row}>
                      <Text style={h.name}>{selected.organizerName}</Text>
                      {selected.organizerVerified && (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color={colors.green}
                        />
                      )}
                    </View>
                    <Text style={text.muted}>Hangout host</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setModal(null);
                        router.push({
                          pathname: "/person",
                          params: { id: selected.organizerId },
                        });
                      }}
                      hitSlop={8}
                    >
                      <Text style={h.link}>View profile</Text>
                    </Pressable>
                  </View>
                  <View style={h.panel}>
                    <Spots
                      count={selected.memberCount}
                      capacity={selected.capacity}
                    />
                    <View style={h.divider} />
                    <View style={h.row}>
                      <Ionicons
                        name="calendar-outline"
                        size={18}
                        color={x.rust}
                      />
                      <Text style={[text.body, { flex: 1 }]}>
                        {fmtRange(selected.startsAt, selected.endsAt)}
                      </Text>
                    </View>
                    {offer.data ? (
                      <View style={h.row}>
                        <Ionicons
                          name="pricetag-outline"
                          size={18}
                          color={x.rust}
                        />
                        <Text style={[text.body, { flex: 1 }]}>
                          Offer: {offer.data.title}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {!!selected.members?.length && (
                    <View style={{ gap: 10 }}>
                      <Text style={h.sectionLabel}>
                        Members in this hangout ({selected.members.length})
                      </Text>
                      {selected.members.map((m) => (
                        <Pressable
                          key={m.id}
                          accessibilityRole="button"
                          accessibilityLabel={
                            m.own ? "You" : `View ${m.name}'s profile`
                          }
                          disabled={m.own}
                          onPress={() => {
                            setModal(null);
                            router.push({
                              pathname: "/person",
                              params: { id: m.id },
                            });
                          }}
                          style={({ pressed }) => [
                            h.member,
                            pressed && { opacity: 0.8 },
                          ]}
                        >
                          <Avatar id={m.photoId} size={46} />
                          <View style={[h.row, { flex: 1 }]}>
                            <Text style={text.label} numberOfLines={1}>
                              {m.own ? "You" : m.name}
                            </Text>
                            {m.verified && (
                              <Ionicons
                                name="checkmark-circle"
                                size={16}
                                color={colors.green}
                              />
                            )}
                          </View>
                          {!m.own && (
                            <>
                              <Text style={h.link}>View profile</Text>
                              <Ionicons
                                name="chevron-forward"
                                size={18}
                                color={colors.muted}
                              />
                            </>
                          )}
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {selected.description ? (
                    <View style={{ gap: 6 }}>
                      <Text style={h.sectionLabel}>About this hangout</Text>
                      <Text
                        style={[text.body, { fontSize: 15, lineHeight: 23 }]}
                      >
                        {selected.description}
                      </Text>
                    </View>
                  ) : null}
                  {selected.status === "pending" && (
                    <Pill
                      tone="warm"
                      icon="hourglass-outline"
                      label="Request pending"
                    />
                  )}
                  {selected.status === "accepted" && !selected.own && (
                    <Pill
                      tone="good"
                      icon="checkmark-circle"
                      label="You're in this hangout"
                    />
                  )}
                  <View style={{ gap: 10 }}>
                    {selected.status === "none" && (
                      <PillButton
                        icon="hand-right-outline"
                        label={
                          belongs
                            ? "Already in a hangout"
                            : selected.memberCount >= selected.capacity
                              ? "Hangout full"
                              : "Request to join"
                        }
                        disabled={
                          busy ||
                          belongs ||
                          selected.memberCount >= selected.capacity
                        }
                        onPress={() =>
                          void run(`${root}/${selected.id}/request`, {})
                        }
                      />
                    )}
                    {selected.chatId ? (
                      <PillButton
                        icon="chatbubbles-outline"
                        label="Open private chat"
                        onPress={() => {
                          setModal(null);
                          router.push({
                            pathname: "/plan-group",
                            params: { id: selected.chatId! },
                          });
                        }}
                      />
                    ) : null}
                    {selected.own && offer.data ? (
                      <PillButton
                        icon="restaurant-outline"
                        label="Request restaurant booking"
                        disabled={busy}
                        onPress={() =>
                          void run("/experience-redemptions/bookings/request", {
                            activityId: selected.id,
                            offerId: offer.data!.id,
                            startsAt: selected.startsAt,
                            endsAt: selected.endsAt,
                          })
                        }
                      />
                    ) : null}
                    {["pending", "accepted"].includes(selected.status) && (
                      <PillButton
                        variant="outline"
                        label={
                          selected.status === "pending"
                            ? "Cancel request"
                            : "Leave hangout"
                        }
                        disabled={busy}
                        onPress={() =>
                          void run(`${root}/${selected.id}/leave`, {})
                        }
                      />
                    )}
                    {selected.own && (
                      <PillButton
                        variant="outline"
                        label="Close hangout"
                        disabled={busy}
                        onPress={() =>
                          void run(`${root}/${selected.id}/close`, {})
                        }
                      />
                    )}
                  </View>
                  {selected.own && (
                    <OwnerRequests eventId={eventId} hangoutId={selected.id} />
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const h = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  link: { color: colors.teal, fontWeight: "700", fontSize: 13 },
  story: { alignItems: "center", width: 68, gap: 4 },
  storyAdd: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.teal,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F4FAF8",
  },
  storyRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  storyText: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,40,43,0.55)",
  },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.ivory,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#DDCFC3",
  },
  sheetTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.charcoal,
    letterSpacing: -0.5,
    flex: 1,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 20,
    backgroundColor: x.panel,
    borderWidth: 1,
    borderColor: x.line,
  },
  profile: { alignItems: "center", gap: 4, paddingTop: 4 },
  profileRing: {
    padding: 4,
    borderRadius: 48,
    borderWidth: 3,
    borderColor: colors.coral,
    marginBottom: 6,
  },
  name: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.tealDark,
    letterSpacing: -0.4,
  },
  panel: {
    gap: 14,
    padding: 16,
    borderRadius: 22,
    backgroundColor: x.panel,
    borderWidth: 1,
    borderColor: x.line,
  },
  divider: { height: 1, backgroundColor: x.line },
  bar: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.line,
    overflow: "hidden",
  },
  barFill: { height: 8, borderRadius: 4 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: x.rust,
    textTransform: "uppercase",
  },
  member: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 18,
    backgroundColor: x.panel,
    borderWidth: 1,
    borderColor: x.line,
  },
  request: {
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: x.panel,
    borderWidth: 1,
    borderColor: x.line,
  },
});
