import React, { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Field, Header, Notice, Screen, text } from "../components/ui";
import { colors as c } from "../theme";
import {
  DateTile,
  EmptyState,
  Hero,
  Panel,
  Pill,
  PillButton,
  Section,
  fmtRange,
  time,
  x,
} from "../components/ExperienceUI";
import { api } from "../services/api";

type Booking = {
  _id: string;
  offerTitle: string;
  startsAt: string;
  endsAt: string;
};
type Coupon = {
  couponId: string;
  status: string;
  validFrom: string;
  validUntil: string;
};
type Attendance = { memberId: string; name: string; status: string };
type Request = {
  id: string;
  status: string;
  expiresAt: string;
  requiredAttendance: number;
  responses: Attendance[];
  bill: {
    totalMinor: number;
    eligibleMinor: number;
    discountBasisPoints: number;
  };
  calculation: { discountMinor: number; finalEligibleMinor: number };
};

function minorAmount(value: string): number | null {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export default function ExperienceStaff() {
  const client = useQueryClient();
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [total, setTotal] = useState("");
  const [eligible, setEligible] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [pin, setPin] = useState<{
    name: string;
    value: string;
    expiresAt: string;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const bookings = useQuery({
    queryKey: ["experience-staff-bookings"],
    queryFn: () => api<Booking[]>("/experience-redemptions/staff/bookings"),
    retry: false,
  });
  const requests = useQuery({
    queryKey: ["experience-staff-requests"],
    queryFn: () =>
      api<{ id: string; expiresAt: string; status: string }[]>(
        "/experience-redemptions/staff/requests",
      ),
    retry: false,
    refetchInterval: 15000,
  });
  const active = useQuery({
    queryKey: ["experience-staff-request", requestId],
    enabled: !!requestId,
    queryFn: () =>
      api<Request>(`/experience-redemptions/staff/requests/${requestId}`),
    retry: false,
    refetchInterval: 5000,
  });
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function confirmBooking(booking: Booking) {
    await act(async () => {
      await api(`/experience-redemptions/bookings/${booking._id}/confirm`, {
        method: "POST",
        body: "{}",
      });
      setMessage("Booking confirmed.");
      await client.invalidateQueries({
        queryKey: ["experience-staff-bookings"],
      });
    });
  }
  async function lookup() {
    await act(async () => {
      const result = await api<Coupon>(
        "/experience-redemptions/staff/coupon-lookup",
        { method: "POST", body: JSON.stringify({ code: code.trim() }) },
      );
      setCoupon(result);
      setRequestId(null);
      setPin(null);
    });
  }
  async function start() {
    const totalMinor = minorAmount(total),
      eligibleMinor = minorAmount(eligible);
    if (
      totalMinor === null ||
      eligibleMinor === null ||
      eligibleMinor > totalMinor
    ) {
      setMessage(
        "Enter valid rupee amounts. The eligible amount cannot exceed the total.",
      );
      return;
    }
    await act(async () => {
      const result = await api<{ requestId: string }>(
        `/experience-redemptions/coupons/${coupon!.couponId}/start`,
        { method: "POST", body: JSON.stringify({ totalMinor, eligibleMinor }) },
      );
      setRequestId(result.requestId);
      setMessage("Attendance request started.");
    });
  }
  async function issuePin(member: Attendance) {
    await act(async () => {
      const result = await api<{ pin: string; expiresAt: string }>(
        `/experience-redemptions/${requestId}/fallback/${member.memberId}/pin`,
        { method: "POST", body: "{}" },
      );
      setPin({
        name: member.name,
        value: result.pin,
        expiresAt: result.expiresAt,
      });
    });
  }
  async function complete() {
    await act(async () => {
      const result = await api<{
        calculation: { discountMinor: number; finalEligibleMinor: number };
      }>(`/experience-redemptions/${requestId}/complete`, {
        method: "POST",
        body: "{}",
      });
      setMessage(
        `Coupon redeemed. Discount ₹${(result.calculation.discountMinor / 100).toFixed(2)}; eligible balance ₹${(result.calculation.finalEligibleMinor / 100).toFixed(2)}.`,
      );
      setPin(null);
      await active.refetch();
    });
  }
  const money = (minor: number) => `₹${(minor / 100).toFixed(2)}`;
  const statusLabel = (value: string) =>
    value
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/^\w/, (ch) => ch.toUpperCase());
  const memberTone = (value: string) =>
    value === "PRESENT_VERIFIED"
      ? "good"
      : value === "ABSENT"
        ? "warm"
        : "mint";
  return (
    <Screen width="reading">
      <Header title="Restaurant staff" back />
      <View style={{ gap: 28, paddingTop: 8, paddingBottom: 12 }}>
        <Hero
          eyebrow="RESTAURANT STAFF"
          title="Confirm bookings and redeem coupons."
          body="Check group attendance, then apply the member discount at the table."
        />
        {!!message && <Notice>{message}</Notice>}

        <Section
          icon="calendar-outline"
          title="Booking requests"
          subtitle="Confirm a time to hold the table for the group."
        >
          {bookings.isPending ? (
            <ActivityIndicator color={c.teal} />
          ) : bookings.error ? (
            <Notice>{bookings.error.message}</Notice>
          ) : !bookings.data?.length ? (
            <EmptyState
              icon="calendar-outline"
              title="No pending requests"
              body="New booking requests will appear here."
            />
          ) : (
            bookings.data.map((booking) => (
              <Panel key={booking._id}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                  }}
                >
                  <DateTile iso={booking.startsAt} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text
                      style={{
                        fontSize: 18,
                        lineHeight: 23,
                        fontWeight: "700",
                        color: c.tealDark,
                      }}
                    >
                      {booking.offerTitle}
                    </Text>
                    <Text style={text.muted}>
                      {fmtRange(booking.startsAt, booking.endsAt)}
                    </Text>
                  </View>
                </View>
                <PillButton
                  label="Confirm booking"
                  icon="checkmark-circle-outline"
                  disabled={busy}
                  onPress={() => void confirmBooking(booking)}
                />
              </Panel>
            ))
          )}
        </Section>

        <Section
          icon="ticket-outline"
          title="Redeem a coupon"
          subtitle="Enter the group's coupon code to start the attendance check."
        >
          {requests.data?.map((item) => (
            <PillButton
              key={item.id}
              variant="outline"
              icon="play-outline"
              label={`Resume request · expires ${time(item.expiresAt)}`}
              onPress={() => {
                setPin(null);
                setRequestId(item.id);
              }}
            />
          ))}
          <Panel>
            <Field
              label="Group coupon code"
              value={code}
              onChangeText={setCode}
              autoCapitalize="none"
            />
            <PillButton
              label="Find coupon"
              icon="search-outline"
              disabled={busy || !code.trim()}
              onPress={() => void lookup()}
            />
          </Panel>
          {coupon && (
            <Panel>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <Pill
                  tone={coupon.status === "GENERATED" ? "good" : "warm"}
                  label={statusLabel(coupon.status)}
                />
              </View>
              <Text style={text.muted}>
                Valid {new Date(coupon.validFrom).toLocaleString()} –{" "}
                {new Date(coupon.validUntil).toLocaleString()}
              </Text>
              <Field
                label="Total bill (₹)"
                value={total}
                onChangeText={setTotal}
                keyboardType="decimal-pad"
              />
              <Field
                label="Eligible members’ bill (₹)"
                value={eligible}
                onChangeText={setEligible}
                keyboardType="decimal-pad"
              />
              <Text style={text.muted}>
                Enter the actual eligible subtotal; do not include non-member
                orders.
              </Text>
              <PillButton
                label="Request attendance"
                disabled={busy || coupon.status !== "GENERATED" || !!requestId}
                onPress={() => void start()}
              />
            </Panel>
          )}
        </Section>

        {active.data && (
          <Section icon="people-outline" title="Attendance">
            <Panel>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Pill
                  tone="mint"
                  icon="people-outline"
                  label={`${active.data.requiredAttendance} required`}
                />
                <Pill
                  tone="warm"
                  icon="time-outline"
                  label={`Expires ${time(active.data.expiresAt)}`}
                />
              </View>
              <View
                style={{
                  gap: 8,
                  padding: 14,
                  borderRadius: 16,
                  backgroundColor: c.white,
                  borderWidth: 1,
                  borderColor: x.line,
                }}
              >
                {(
                  [
                    ["Eligible bill", money(active.data.bill.eligibleMinor)],
                    ["Discount", money(active.data.calculation.discountMinor)],
                    [
                      "Eligible balance",
                      money(active.data.calculation.finalEligibleMinor),
                    ],
                  ] as const
                ).map(([label, value]) => (
                  <View
                    key={label}
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={text.muted}>{label}</Text>
                    <Text style={text.label}>{value}</Text>
                  </View>
                ))}
              </View>
              {active.data.responses.map((member) => (
                <View key={member.memberId} style={{ gap: 8 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        flex: 1,
                      }}
                    >
                      <Ionicons
                        name="person-circle-outline"
                        size={24}
                        color={c.teal}
                      />
                      <Text style={[text.label, { flex: 1 }]} numberOfLines={1}>
                        {member.name}
                      </Text>
                    </View>
                    <Pill
                      tone={memberTone(member.status)}
                      label={statusLabel(member.status)}
                    />
                  </View>
                  {member.status === "FALLBACK_REQUIRED" && (
                    <PillButton
                      variant="outline"
                      label="Issue PIN after checking member"
                      disabled={busy}
                      onPress={() => void issuePin(member)}
                    />
                  )}
                </View>
              ))}
              {pin && (
                <Notice>
                  PIN for {pin.name}: {pin.value}. Expires at{" "}
                  {time(pin.expiresAt)}. Show it only to this member.
                </Notice>
              )}
              <PillButton
                label="Confirm and complete redemption"
                icon="checkmark-done-outline"
                disabled={
                  busy || active.data.status !== "APPROVAL_THRESHOLD_MET"
                }
                onPress={() => void complete()}
              />
            </Panel>
          </Section>
        )}
        {active.error && <Notice>{active.error.message}</Notice>}
      </View>
    </Screen>
  );
}
