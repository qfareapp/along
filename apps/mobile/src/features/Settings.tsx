import React, { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import {
  Button,
  card,
  DemoNotice,
  Empty,
  Header,
  Notice,
  Screen,
  text,
} from "../components/ui";
import { useAlong } from "../store/useAlong";
import { api, signOutSession, UnsentMessagesError, demoMode } from "../services/api";
import { colors as c } from "../theme";
import { useOnboarding } from "../store/useOnboarding";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ActivityNotifications from "./ActivityNotifications";
import { openPhoneNotificationSettings } from "../services/pushNotifications";
import type { IconName } from "./data";

export function Settings() {
  const client = useQueryClient();
  const state = useAlong();
  const [confirm, setConfirm] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const [signoutError, setSignoutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [unsentCount, setUnsentCount] = useState(0);
  async function signout(discardUnsent = false) {
    if (signingOut) return;
    setSigningOut(true);
    setSignoutError("");
    try {
      await signOutSession(discardUnsent);
      useOnboarding.getState().reset();
      client.clear();
      state.reset();
      router.replace("/");
    } catch (error) {
      if (error instanceof UnsentMessagesError) setUnsentCount(error.count);
      else setSignoutError("Could not sign out securely or check unsent messages. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }
  const showPhoneSettings =
    !demoMode && (Platform.OS === "android" || Platform.OS === "ios");
  return (
    <Screen>
      <Header title="Settings" back />
      {!!signoutError && <Notice>{signoutError}</Notice>}

      <Section title="Notifications" first>
        <SettingsRow
          icon="notifications-outline"
          title="Notification Centre"
          subtitle="Matches, messages and plan updates"
          onPress={() => router.push("/notifications")}
          last={!showPhoneSettings}
        />
        {showPhoneSettings && (
          <SettingsRow
            icon="phone-portrait-outline"
            title="Phone notification settings"
            subtitle="Sounds, banners and alerts on this device"
            onPress={() => {
              setNotificationError("");
              void openPhoneNotificationSettings().catch(() =>
                setNotificationError(
                  "Could not open notification settings. Please try again.",
                ),
              );
            }}
            last
          />
        )}
      </Section>
      {!!notificationError && <Notice>{notificationError}</Notice>}

      <Section title="Privacy & safety">
        <SettingsRow
          icon="people-outline"
          title="Social privacy & Close Circle"
          subtitle="Control who sees you and your plans"
          onPress={() => router.push("/social-settings")}
        />
        <SettingsRow
          icon="shield-checkmark-outline"
          title="Safety Centre"
          subtitle="Report a concern and read safety tips"
          onPress={() => router.push("/safety")}
          last
        />
      </Section>

      <Section title="Blocked members">
        {!demoMode ? (
          <BlockedMembers />
        ) : state.blocked.length ? (
          state.blocked.map((id, i) => (
            <BlockedRow
              key={id}
              name={id}
              capitalize
              last={i === state.blocked.length - 1}
              onUnblock={() =>
                state.update({
                  blocked: state.blocked.filter((v) => v !== id),
                })
              }
            />
          ))
        ) : (
          <EmptyBlocked />
        )}
      </Section>
      <Notice>
        Along shows approximate areas. Exact addresses and daily routes should
        stay private.
      </Notice>

      <Section title="Legal & support">
        <SettingsRow
          icon="lock-closed-outline"
          title="Privacy Policy"
          onPress={() => router.push("/policies?section=privacy")}
        />
        <SettingsRow
          icon="document-text-outline"
          title="Terms & Community Guidelines"
          onPress={() => router.push("/policies?section=terms")}
        />
        <SettingsRow
          icon="heart-outline"
          title="Child Safety Standards"
          onPress={() => router.push("/policies?section=child-safety")}
        />
        <SettingsRow
          icon="chatbubble-ellipses-outline"
          title="Contact support"
          onPress={() => router.push("/safety?category=support")}
          last
        />
      </Section>

      <Section title="Account">
        <SettingsRow
          icon="log-out-outline"
          title="Sign Out"
          loading={signingOut}
          onPress={() => {
            void signout();
          }}
          last={!demoMode}
        />
        {demoMode && (
          <SettingsRow
            icon="refresh-outline"
            title="Reset Preview Data"
            subtitle="Clear everything saved in this preview"
            onPress={() => setConfirm(!confirm)}
            last
          />
        )}
      </Section>
      {unsentCount > 0 && (
        <View style={{ marginTop: 12, gap: 10 }}>
          <Notice>
            You have {unsentCount} unsent {unsentCount === 1 ? "message" : "messages"} on this device. Signing out will permanently remove {unsentCount === 1 ? "it" : "them"}. Stay signed in to retry, or discard and sign out.
          </Notice>
          <Button variant="outline" onPress={() => setUnsentCount(0)} disabled={signingOut}>Stay signed in</Button>
          <Button variant="coral" onPress={() => void signout(true)} disabled={signingOut}>Discard and sign out</Button>
        </View>
      )}
      {confirm && (
        <View style={{ marginTop: 6 }}>
          <Notice>
            This clears plans, messages, likes and profile details saved in this
            preview on this device.
          </Notice>
          <Button
            variant="coral"
            onPress={() => {
              void signout();
            }}
          >
            Clear Data & Start Again
          </Button>
        </View>
      )}
      {!demoMode && (
        <Card style={{ marginTop: 14, borderColor: "#F3CFC8" }}>
          <SettingsRow
            icon="trash-outline"
            title="Delete account"
            subtitle="Permanently remove your profile and photos"
            onPress={() => router.push("/delete-account")}
            destructive
            last
          />
        </Card>
      )}
      <View style={{ height: 10 }} />
      <DemoNotice />
    </Screen>
  );
}
function Section({
  title,
  first,
  children,
}: {
  title: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={{ marginTop: first ? 6 : 24 }}>
      <Text style={sectionTitle}>{title}</Text>
      <Card>{children}</Card>
    </View>
  );
}
/** Shadow lives on the outer view; the inner one clips row highlights to the corners. */
function Card({ style, children }: { style?: ViewStyle; children: ReactNode }) {
  return (
    <View style={[sectionCard, style]}>
      <View style={{ borderRadius: 17, overflow: "hidden" }}>{children}</View>
    </View>
  );
}
function SettingsRow({
  icon,
  title,
  subtitle,
  onPress,
  last,
  loading,
  destructive,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  last?: boolean;
  loading?: boolean;
  destructive?: boolean;
}) {
  const tint = destructive ? DANGER : c.teal;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy: loading, disabled: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        settingsRow,
        pressed && { backgroundColor: destructive ? "#FBE9E6" : "#FBF1E8" },
      ]}
    >
      <View
        style={[
          iconTile,
          { backgroundColor: destructive ? "#FBE9E6" : "#E9F0EB" },
        ]}
      >
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <View style={[rowBody, !last && rowDivider]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={[text.label, destructive && { color: DANGER }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {!!subtitle && (
            <Text style={[text.muted, { fontSize: 12, lineHeight: 17 }]}>
              {subtitle}
            </Text>
          )}
        </View>
        {loading ? (
          <ActivityIndicator size="small" color={tint} />
        ) : (
          <Ionicons name="chevron-forward" size={17} color="#C4B5A9" />
        )}
      </View>
    </Pressable>
  );
}
function BlockedRow({
  name,
  onUnblock,
  last,
  busy,
  disabled,
  capitalize,
}: {
  name: string;
  onUnblock: () => void;
  last?: boolean;
  busy?: boolean;
  disabled?: boolean;
  capitalize?: boolean;
}) {
  const inactive = disabled || busy;
  return (
    <View style={settingsRow}>
      <View style={[iconTile, { backgroundColor: "#F6E9DE" }]}>
        <Text style={{ color: c.teal, fontWeight: "700", fontSize: 15 }}>
          {name.trim().charAt(0).toUpperCase() || "?"}
        </Text>
      </View>
      <View style={[rowBody, !last && rowDivider]}>
        <Text
          style={[
            text.label,
            { flex: 1 },
            capitalize && { textTransform: "capitalize" },
          ]}
          numberOfLines={1}
        >
          {name}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Unblock"
          accessibilityState={{ busy, disabled: inactive }}
          disabled={inactive}
          onPress={onUnblock}
          style={({ pressed }) => [
            pill,
            inactive && !busy && { opacity: 0.5 },
            pressed && { backgroundColor: "#E9F0EB" },
          ]}
        >
          {busy ? (
            <ActivityIndicator size="small" color={c.teal} />
          ) : (
            <Text style={{ color: c.teal, fontWeight: "600", fontSize: 13 }}>
              Unblock
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
function EmptyBlocked() {
  return (
    <View style={settingsRow}>
      <View style={[iconTile, { backgroundColor: "#E9F0EB" }]}>
        <Ionicons name="hand-left-outline" size={18} color={c.teal} />
      </View>
      <View style={rowBody}>
        <Text style={[text.muted, { flex: 1 }]}>
          You haven&apos;t blocked anyone.
        </Text>
      </View>
    </View>
  );
}
function BlockedMembers() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["blocked-members"],
    queryFn: () => api<{ id: string; name: string }[]>("/blocks"),
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function unblock(id: string) {
    setBusy(id);
    setError("");
    try {
      await api(`/blocks/${id}`, { method: "DELETE" });
      await client.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not unblock.");
    } finally {
      setBusy("");
    }
  }
  const members = query.data ?? [];
  return (
    <>
      {query.isPending ? (
        <View style={settingsRow}>
          <View style={iconTile}>
            <ActivityIndicator size="small" color={c.teal} />
          </View>
          <View style={rowBody}>
            <Text style={text.muted}>Loading blocked members…</Text>
          </View>
        </View>
      ) : query.isError ? (
        <View style={{ padding: 14, gap: 4 }}>
          <Notice>Could not load blocked members.</Notice>
          <Button variant="outline" onPress={() => void query.refetch()}>
            Try again
          </Button>
        </View>
      ) : !members.length ? (
        <EmptyBlocked />
      ) : (
        members.map((member, i) => (
          <BlockedRow
            key={member.id}
            name={member.name}
            busy={busy === member.id}
            disabled={!!busy}
            last={i === members.length - 1}
            onUnblock={() => void unblock(member.id)}
          />
        ))
      )}
      {!!error && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 4 }}>
          <Notice>{error}</Notice>
        </View>
      )}
    </>
  );
}
export { default as Safety } from "./Safety";
export function Notifications() {
  const state = useAlong();
  if (!demoMode) return <ActivityNotifications />;
  return (
    <Screen>
      <Header
        title="Your little updates"
        subtitle="All the good things, in one place."
        back
      />
      {state.matched && demoMode ? (
        <Pressable
          onPress={() => {
            state.update({ notificationRead: true });
            router.push("/conversation");
          }}
          style={[
            row,
            {
              marginTop: 20,
              backgroundColor: state.notificationRead ? "#FCF2E8" : "#F9DFCE",
              borderRadius: 18,
              padding: 18,
            },
          ]}
        >
          <Ionicons name="heart" color={c.coralBright} size={25} />
          <View style={{ flex: 1 }}>
            <Text style={text.label}>A new preview connection</Text>
            <Text style={text.muted}>
              You and Ananya connected over coffee.
            </Text>
          </View>
          <Ionicons name="chevron-forward" color={c.teal} size={18} />
        </Pressable>
      ) : (
        <Empty
          icon="notifications-outline"
          title="You’re all caught up"
          description="New matches, messages and plan updates will appear here."
        />
      )}
      <Notice>
        In-app notifications are the baseline. Remote push notifications require
        service setup and a development build on supported platforms.
      </Notice>
      <DemoNotice />
    </Screen>
  );
}
const row = {
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: 13,
  paddingVertical: 18,
  borderBottomWidth: 1,
  borderBottomColor: "#F0E3D8",
};
const DANGER = "#BA4034";
const sectionTitle: TextStyle = {
  fontSize: 12,
  fontWeight: "700",
  letterSpacing: 0.8,
  textTransform: "uppercase",
  color: c.muted,
  marginBottom: 8,
  marginLeft: 4,
};
const sectionCard: ViewStyle = {
  ...card,
  borderRadius: 18,
};
const settingsRow: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingLeft: 14,
  minHeight: 60,
};
const rowBody: ViewStyle = {
  flex: 1,
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
  alignSelf: "stretch",
  paddingVertical: 12,
  paddingRight: 14,
};
const rowDivider: ViewStyle = {
  borderBottomWidth: 1,
  borderBottomColor: "#F3E8DE",
};
const iconTile: ViewStyle = {
  width: 36,
  height: 36,
  borderRadius: 11,
  alignItems: "center",
  justifyContent: "center",
};
const pill: ViewStyle = {
  minWidth: 84,
  height: 34,
  paddingHorizontal: 14,
  borderRadius: 17,
  borderWidth: 1,
  borderColor: c.teal,
  alignItems: "center",
  justifyContent: "center",
};
