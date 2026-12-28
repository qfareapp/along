import {
  isListableEvent,
  useVisibilityClock,
} from "../services/eventVisibility";
import React, { useState } from "react";
import { EXPERIENCES_COMING_SOON } from "../services/experiences";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { requestLocationPermission } from "../services/locationPermission";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Field, Header, Notice, Screen, text } from "../components/ui";
import {
  DateTile,
  EmptyState,
  Hero,
  Panel,
  Pill,
  PillButton,
  Section,
  fmtFull,
  fmtRange,
  time,
  x,
} from "../components/ExperienceUI";
import { colors as c } from "../theme";
import { api } from "../services/api";
import { router } from "expo-router";
import { MemberPhoto } from "../components/DiscoveryCard";

export type Event = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  attendeeCount: number;
  joined: boolean;
  hasDiscussion?: boolean;
  registrationOpen: boolean;
  saved: boolean;
  attendeePhotos?: string[];
  sponsored?: boolean;
  locationLabel?: string;
  discountLabel?: string;
  groupMin?: number | null;
  groupMax?: number | null;
  branch: string;
  media: { id: string; kind: "photo" | "menu" | "logo" }[];
};
type Pending = {
  id: string;
  branch: string;
  expiresAt: string;
  requiredAttendance: number;
};
type Booking = { _id: string; startsAt: string; endsAt: string };
type Proposal = { _id: string; startsAt: string };
type Coupon = {
  code: string;
  status: string;
  validFrom: string;
  validUntil: string;
};

export default function Experiences() {
  const client = useQueryClient();
  const now = useVisibilityClock();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pins, setPins] = useState<Record<string, string>>({});
  const [coupons, setCoupons] = useState<Record<string, Coupon>>({});
  const [pinOpen, setPinOpen] = useState<Record<string, boolean>>({});
  const [menus, setMenus] = useState<Record<string, boolean>>({});
  const events = useQuery({
    queryKey: ["experience-events"],
    queryFn: () => api<Event[]>("/experience-redemptions/events"),
    retry: false,
    refetchInterval: 15000,
  });
  const visibleEvents = (events.data ?? []).filter((event) =>
    isListableEvent(event, now),
  );
  const pending = useQuery({
    queryKey: ["experience-attendance"],
    queryFn: () => api<Pending[]>("/experience-redemptions/attendance/pending"),
    retry: false,
    refetchInterval: 15000,
  });
  const bookings = useQuery({
    queryKey: ["experience-bookings"],
    queryFn: () => api<Booking[]>("/experience-redemptions/bookings/mine"),
    retry: false,
  });
  const proposals = useQuery({
    queryKey: ["experience-proposals"],
    queryFn: () =>
      api<Proposal[]>("/experience-redemptions/bookings/proposals/mine"),
    retry: false,
  });
  const staff = useQuery({
    queryKey: ["experience-staff-access"],
    queryFn: () =>
      api<{ staff: boolean }>("/experience-redemptions/staff/access"),
    retry: false,
  });
  async function respond(item: Pending, present: boolean) {
    if (busy) return;
    setBusy(item.id);
    setMessage("");
    try {
      let body: object = { present: false };
      if (present) {
        const permission = await requestLocationPermission();
        if (permission.status !== "granted")
          throw new Error(
            "Location permission is needed for this check. You can request a staff PIN instead.",
          );
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (location.coords.accuracy == null)
          throw new Error(
            "Location accuracy is unavailable. Try again or request a staff PIN.",
          );
        body = {
          present: true,
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          accuracyMeters: location.coords.accuracy,
          measuredAt: location.timestamp,
        };
      }
      const result = await api<{ status: string }>(
        `/experience-redemptions/${item.id}/attendance`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setMessage(
        result.status === "PRESENT_VERIFIED"
          ? "Your attendance is confirmed."
          : result.status === "ABSENT"
            ? "Your response was recorded."
            : "We couldn't confirm your location. Try again or request a staff PIN.",
      );
      await client.invalidateQueries({ queryKey: ["experience-attendance"] });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not record your response.",
      );
    } finally {
      setBusy(null);
    }
  }
  function cancelProposal(id: string) {
    setBusy(id);
    void api(`/experience-redemptions/bookings/${id}/cancel`, {
      method: "POST",
      body: "{}",
    })
      .then(() =>
        client.invalidateQueries({ queryKey: ["experience-proposals"] }),
      )
      .catch((error) =>
        setMessage(
          error instanceof Error ? error.message : "Could not cancel request.",
        ),
      )
      .finally(() => setBusy(null));
  }
  function loadCoupon(id: string) {
    setBusy(id);
    void api<Coupon>(`/experience-redemptions/bookings/${id}/coupon`)
      .then((coupon) => setCoupons((current) => ({ ...current, [id]: coupon })))
      .catch((error) =>
        setMessage(
          error instanceof Error ? error.message : "Coupon unavailable.",
        ),
      )
      .finally(() => setBusy(null));
  }
  function requestPin(id: string) {
    setBusy(id);
    void api(`/experience-redemptions/${id}/fallback`, {
      method: "POST",
      body: "{}",
    })
      .then(() => setMessage("Ask the venue staff for your attendance PIN."))
      .catch((error) =>
        setMessage(
          error instanceof Error ? error.message : "Could not request a PIN.",
        ),
      )
      .finally(() => setBusy(null));
  }
  function confirmPin(id: string) {
    setBusy(id);
    void api<{ verified: boolean }>(
      `/experience-redemptions/${id}/fallback/confirm`,
      { method: "POST", body: JSON.stringify({ pin: pins[id] }) },
    )
      .then((result) => {
        setMessage(
          result.verified
            ? "Your attendance is confirmed."
            : "That PIN was not accepted.",
        );
        if (result.verified) setPins((current) => ({ ...current, [id]: "" }));
      })
      .catch((error) =>
        setMessage(
          error instanceof Error ? error.message : "Could not verify PIN.",
        ),
      )
      .finally(() => setBusy(null));
  }
  function toggleEvent(event: Event) {
    setBusy(event.id);
    setMessage("");
    void api(
      `/experience-redemptions/events/${event.id}/${event.joined ? "leave" : "join"}`,
      { method: "POST", body: "{}" },
    )
      .then(() => {
        setMessage(
          event.joined ? "You left the event." : "You joined the event.",
        );
        return Promise.all([
          client.invalidateQueries({ queryKey: ["experience-events"] }),
          client.invalidateQueries({
            queryKey: ["community-sponsored-events"],
          }),
        ]);
      })
      .catch((error) =>
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not update your place.",
        ),
      )
      .finally(() => setBusy(null));
  }
  function saveEvent(event: Event) {
    setBusy(event.id);
    void api(`/experience-redemptions/events/${event.id}/save`, {
      method: "POST",
      body: JSON.stringify({ saved: !event.saved }),
    })
      .then(() =>
        Promise.all([
          client.invalidateQueries({ queryKey: ["experience-events"] }),
          client.invalidateQueries({
            queryKey: ["community-sponsored-events"],
          }),
        ]),
      )
      .catch((error) =>
        setMessage(
          error instanceof Error ? error.message : "Could not save event.",
        ),
      )
      .finally(() => setBusy(null));
  }
  const hasBookings = !!(proposals.data?.length || bookings.data?.length);
  return (
    <Screen width="reading">
      <Header title="Experiences" back />
      <View style={st.page}>
        <Hero
          eyebrow="EXPERIENCES"
          title="Shared experiences, together."
          body="Travel, sports, dining and more. Real-world moments made for meeting people."
        >
          {staff.data?.staff && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Partner staff"
              onPress={() => router.push("/experience-staff")}
              style={({ pressed }) => [
                st.staffLink,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="restaurant-outline" size={16} color={c.white} />
              <Text style={st.staffText}>Partner staff</Text>
              <Ionicons name="chevron-forward" size={16} color={c.white} />
            </Pressable>
          )}
        </Hero>
        {!!message && <Notice>{message}</Notice>}

        {!!pending.data?.length && (
          <Section
            icon="location-outline"
            title="Are you there?"
            subtitle="Confirm your attendance so your group's offer can be applied."
          >
            {pending.data.map((item) => (
              <Panel key={item.id}>
                <View style={st.headRow}>
                  <View style={st.tile}>
                    <Ionicons name="restaurant" size={24} color={x.rust} />
                  </View>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={st.title}>{item.branch}</Text>
                    <Pill
                      tone="warm"
                      icon="time-outline"
                      label={`Expires ${time(item.expiresAt)}`}
                    />
                  </View>
                </View>
                <Text style={text.body}>
                  Are you at the venue with your group? If you confirm, Along
                  will use your current location for this check.
                </Text>
                <PillButton
                  label="Yes, I’m here"
                  icon="checkmark-circle-outline"
                  disabled={!!busy}
                  onPress={() => void respond(item, true)}
                />
                <PillButton
                  label="No, I’m not present"
                  variant="outline"
                  disabled={!!busy}
                  onPress={() => void respond(item, false)}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    setPinOpen((current) => ({
                      ...current,
                      [item.id]: !current[item.id],
                    }))
                  }
                  style={st.link}
                >
                  <Text style={st.linkText}>
                    Can’t share location? Use a staff PIN
                  </Text>
                  <Ionicons
                    name={pinOpen[item.id] ? "chevron-up" : "chevron-down"}
                    size={16}
                    color={c.teal}
                  />
                </Pressable>
                {pinOpen[item.id] && (
                  <View style={st.pinBox}>
                    <PillButton
                      label="Request staff PIN"
                      variant="outline"
                      disabled={!!busy}
                      onPress={() => requestPin(item.id)}
                    />
                    <Field
                      label="Staff PIN"
                      value={pins[item.id] ?? ""}
                      onChangeText={(value) =>
                        setPins((current) => ({
                          ...current,
                          [item.id]: value.replace(/\D/g, "").slice(0, 6),
                        }))
                      }
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                    <PillButton
                      label="Confirm PIN"
                      disabled={!!busy || (pins[item.id] ?? "").length !== 6}
                      onPress={() => confirmPin(item.id)}
                    />
                  </View>
                )}
              </Panel>
            ))}
          </Section>
        )}
        {pending.error && <Notice>{pending.error.message}</Notice>}

        {(hasBookings || bookings.error || proposals.error) && (
          <Section icon="calendar-outline" title="My bookings">
            {proposals.data?.map((proposal) => (
              <Panel key={proposal._id}>
                <View style={st.headRow}>
                  <DateTile iso={proposal.startsAt} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Pill
                      tone="warm"
                      icon="hourglass-outline"
                      label="Awaiting confirmation"
                    />
                    <Text style={st.title}>{fmtFull(proposal.startsAt)}</Text>
                  </View>
                </View>
                <Text style={text.muted}>
                  The venue hasn’t confirmed this booking yet.
                </Text>
                <PillButton
                  label="Cancel request"
                  variant="outline"
                  disabled={!!busy}
                  onPress={() => cancelProposal(proposal._id)}
                />
              </Panel>
            ))}
            {bookings.data?.map((booking) => (
              <Panel key={booking._id}>
                <View style={st.headRow}>
                  <DateTile iso={booking.startsAt} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Pill
                      tone="good"
                      icon="checkmark-circle"
                      label="Confirmed"
                    />
                    <Text style={st.title}>
                      {fmtRange(booking.startsAt, booking.endsAt)}
                    </Text>
                  </View>
                </View>
                {coupons[booking._id] ? (
                  <View style={st.ticket}>
                    <Text style={st.ticketLabel}>COUPON CODE</Text>
                    <Text selectable style={st.ticketCode}>
                      {coupons[booking._id]?.code}
                    </Text>
                    <Text style={text.muted}>
                      Status: {coupons[booking._id]?.status}
                    </Text>
                  </View>
                ) : (
                  <PillButton
                    label="View coupon"
                    icon="ticket-outline"
                    disabled={!!busy}
                    onPress={() => loadCoupon(booking._id)}
                  />
                )}
              </Panel>
            ))}
            {(bookings.error || proposals.error) && (
              <Notice>
                Could not load your bookings. Please try again later.
              </Notice>
            )}
          </Section>
        )}

        {EXPERIENCES_COMING_SOON ? (
          <Panel>
            <View style={st.soon}>
              <View style={st.soonIcon}>
                <Ionicons name="sparkles" size={30} color={c.white} />
              </View>
              <Text style={st.soonTitle}>New experiences are coming soon</Text>
              <Text style={st.soonBody}>
                We&apos;re lining up events worth showing up for. Check back
                soon and be the first to join.
              </Text>
            </View>
          </Panel>
        ) : (
          <Section
            icon="sparkles-outline"
            title="Events"
            subtitle="Join individually and reserve your place."
          >
            {events.isPending ? (
              <ActivityIndicator color={c.teal} />
            ) : events.error ? (
              <Notice>{events.error.message}</Notice>
            ) : !visibleEvents.length ? (
              <EmptyState
                icon="sparkles-outline"
                title="No events right now"
                body="New events will show up here."
              />
            ) : (
              visibleEvents.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  busy={!!busy}
                  menuOpen={!!menus[event.id]}
                  onMenu={() =>
                    setMenus((current) => ({
                      ...current,
                      [event.id]: !current[event.id],
                    }))
                  }
                  onToggle={() => toggleEvent(event)}
                  onSave={() => saveEvent(event)}
                />
              ))
            )}
          </Section>
        )}
      </View>
    </Screen>
  );
}

export function EventCard({
  event,
  busy,
  menuOpen,
  onMenu,
  onToggle,
  onSave,
}: {
  event: Event;
  busy: boolean;
  menuOpen: boolean;
  onMenu: () => void;
  onToggle: () => void;
  onSave: () => void;
}) {
  const photo = event.media.find((m) => m.kind === "photo");
  const menu = event.media.filter((m) => m.kind === "menu");
  const logo = event.media.find((m) => m.kind === "logo");
  const left = Math.max(0, event.capacity - event.attendeeCount);
  const full = left === 0;
  const limited =
    !full && left <= Math.max(3, Math.ceil(event.capacity * 0.25));
  const start = new Date(event.startsAt);
  const disabled = busy || (!event.joined && (full || !event.registrationOpen));
  const faces = event.attendeePhotos ?? [];
  const label = event.joined
    ? "Leave"
    : full
      ? "Event full"
      : !event.registrationOpen
        ? "Registration closed"
        : "Join Experience";
  return (
    <View style={ev.card}>
      <View style={ev.hero}>
        {photo ? (
          <MemberPhoto
            path={`/experience-redemptions/media/${photo.id}`}
            resizeMode="cover"
            style={ev.heroImage}
          />
        ) : (
          <View style={[ev.heroImage, ev.center]}>
            <Ionicons name="restaurant-outline" size={38} color={c.teal} />
          </View>
        )}
        {event.sponsored && (
          <View style={ev.sponsor}>
            <Ionicons name="sparkles" size={15} color={c.white} />
            <Text style={ev.sponsorText}>Sponsored Experience</Text>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={event.saved ? "Remove saved event" : "Save event"}
          accessibilityState={{ selected: event.saved }}
          disabled={busy}
          hitSlop={8}
          onPress={onSave}
          style={ev.heart}
        >
          <Ionicons
            name={event.saved ? "heart" : "heart-outline"}
            size={28}
            color={event.saved ? c.coral : c.white}
          />
        </Pressable>
      </View>

      <View style={ev.body}>
        <View style={ev.titleRow}>
          {logo ? (
            <MemberPhoto
              path={`/experience-redemptions/media/${logo.id}`}
              resizeMode="contain"
              style={ev.logo}
            />
          ) : (
            <View style={[ev.logo, ev.center]}>
              <Ionicons
                name="restaurant-outline"
                size={30}
                color={c.coralBright}
              />
            </View>
          )}
          <View style={ev.rule} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={ev.title}>{event.title}</Text>
            <Text style={ev.tagline} numberOfLines={3}>
              {event.description || event.branch}
            </Text>
          </View>
        </View>

        <View style={ev.meta}>
          <Meta
            icon="calendar-outline"
            label={start.toLocaleDateString([], {
              weekday: "short",
              month: "short",
              day: "numeric",
            })}
          />
          <Meta
            icon="time-outline"
            label={start.toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })}
          />
          {!!event.locationLabel && (
            <Meta icon="location-outline" label={event.locationLabel} />
          )}
        </View>

        <View style={ev.chips}>
          {!!event.discountLabel && (
            <View style={[ev.chip, { backgroundColor: "#DDF0EE" }]}>
              <Ionicons name="pricetag-outline" size={17} color={c.teal} />
              <Text style={[ev.chipText, { color: c.teal }]}>
                {event.discountLabel}
              </Text>
            </View>
          )}
          {event.groupMin != null && event.groupMax != null && (
            <View style={[ev.chip, { backgroundColor: "#EFE9E7" }]}>
              <Ionicons name="people-outline" size={17} color={c.charcoal} />
              <Text style={[ev.chipText, { color: c.charcoal }]}>
                Min {event.groupMin} • Max {event.groupMax}
              </Text>
            </View>
          )}
          {(limited || full) && (
            <View style={[ev.chip, { backgroundColor: "#FBE4DB" }]}>
              <Ionicons name="time-outline" size={17} color="#C4533D" />
              <Text style={[ev.chipText, { color: "#C4533D" }]}>
                {full ? "Event full" : "Limited Slots"}
              </Text>
            </View>
          )}
        </View>

        {menu.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={onMenu}
            style={ev.menuLink}
          >
            <Ionicons name="book-outline" size={16} color={c.teal} />
            <Text style={ev.menuText}>
              {menuOpen ? "Hide menu" : "View menu"}
            </Text>
            <Ionicons
              name={menuOpen ? "chevron-up" : "chevron-down"}
              size={16}
              color={c.teal}
            />
          </Pressable>
        )}
        {menuOpen &&
          menu.map((m) => (
            <MemberPhoto
              key={m.id}
              path={`/experience-redemptions/media/${m.id}`}
              resizeMode="contain"
              style={ev.menuImage}
            />
          ))}

        <View style={ev.footer}>
          <View style={ev.joined}>
            {faces.length > 0 && (
              <View style={ev.faces}>
                {faces.map((id, i) => (
                  <MemberPhoto
                    key={id}
                    id={id}
                    resizeMode="cover"
                    style={[
                      ev.face,
                      {
                        marginLeft: i === 0 ? 0 : -14,
                        zIndex: faces.length - i,
                      },
                    ]}
                  />
                ))}
              </View>
            )}
            <Text style={ev.joinedText} numberOfLines={2}>
              {event.attendeeCount === 0
                ? "Be the first to join"
                : `${event.attendeeCount} ${event.attendeeCount === 1 ? "person" : "people"} joined`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={disabled}
            onPress={onToggle}
            style={({ pressed }) => [
              ev.join,
              event.joined && ev.joinOutline,
              disabled && { opacity: 0.5 },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={[ev.joinText, event.joined && { color: c.teal }]}>
              {label}
            </Text>
            {!event.joined && !disabled && (
              <Ionicons name="chevron-forward" size={20} color={c.white} />
            )}
          </Pressable>
        </View>
        {event.joined && event.hasDiscussion && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/event-discussion",
                params: { eventId: event.id },
              })
            }
            style={{ paddingTop: 12 }}
          >
            <Text style={[text.label, { color: c.teal }]}>
              Open event discussion
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
function Meta({
  icon,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}) {
  return (
    <View style={ev.metaItem}>
      <Ionicons name={icon} size={20} color="#C4533D" />
      <Text style={ev.metaText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
const ev = StyleSheet.create({
  card: {
    backgroundColor: "#FFF6F2",
    borderRadius: 28,
    padding: 10,
    shadowColor: "#6B4836",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 4,
  },
  hero: { borderRadius: 22, overflow: "hidden", backgroundColor: c.peach },
  heroImage: { width: "100%", aspectRatio: 2.1, backgroundColor: c.soft },
  center: { alignItems: "center", justifyContent: "center" },
  sponsor: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#EE6F5A",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
  },
  sponsorText: { color: c.white, fontSize: 13, fontWeight: "700" },
  heart: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { paddingHorizontal: 8, paddingTop: 16, paddingBottom: 8, gap: 16 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 76, height: 76, borderRadius: 18, backgroundColor: "#FBE9DE" },
  rule: { width: 1, alignSelf: "stretch", backgroundColor: "#E6D9D2" },
  title: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: "700",
    letterSpacing: -0.4,
    color: c.tealDark,
  },
  tagline: {
    fontSize: 14,
    lineHeight: 20,
    fontStyle: "italic",
    color: c.muted,
  },
  meta: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8 },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  metaText: { fontSize: 14, color: c.charcoal, flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 19,
  },
  chipText: { fontSize: 14, fontWeight: "700" },
  menuLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
  },
  menuText: { color: c.teal, fontSize: 13, fontWeight: "700" },
  menuImage: {
    width: "100%",
    height: 420,
    borderRadius: 14,
    backgroundColor: c.soft,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  joined: { flex: 1, gap: 6 },
  faces: { flexDirection: "row" },
  face: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: "#FFF6F2",
    backgroundColor: c.soft,
    overflow: "hidden",
  },
  joinedText: { flexShrink: 1, fontSize: 14, color: c.charcoal },
  join: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 25,
    backgroundColor: "#0B5F63",
  },
  joinOutline: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: c.teal,
  },
  joinText: { color: c.white, fontSize: 16, fontWeight: "700" },
});
const st = StyleSheet.create({
  soon: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 26,
    paddingHorizontal: 8,
  },
  soonIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.coralBright,
  },
  soonTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: c.charcoal,
    textAlign: "center",
  },
  soonBody: {
    fontSize: 14,
    lineHeight: 21,
    color: c.muted,
    textAlign: "center",
  },
  page: { gap: 28, paddingTop: 8, paddingBottom: 12 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  tile: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: x.rustSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "700",
    color: c.tealDark,
    letterSpacing: -0.3,
  },
  staffLink: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    marginTop: 16,
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  staffText: { color: c.white, fontSize: 13, fontWeight: "700" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 36,
  },
  linkText: { color: c.teal, fontSize: 13, fontWeight: "700" },
  pinBox: {
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: x.line,
  },
  ticket: {
    alignItems: "center",
    gap: 4,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: c.coral,
    backgroundColor: c.white,
  },
  ticketLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: c.muted,
  },
  ticketCode: {
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: 2,
    color: c.teal,
  },
  step: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: x.rust,
    textTransform: "uppercase",
  },
  planRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: x.line,
    backgroundColor: c.white,
  },
  planRowOn: { borderColor: c.coral, backgroundColor: "#FFF1EB" },
  discount: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: x.action,
    alignItems: "center",
    justifyContent: "center",
  },
  discountValue: {
    color: c.white,
    fontSize: 20,
    lineHeight: 23,
    fontWeight: "700",
  },
  discountOff: {
    color: c.peach,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
});
