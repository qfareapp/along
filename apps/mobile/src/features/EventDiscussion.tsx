import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
  Pressable,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { IconButton, Notice, text, useKeyboardVisible } from "../components/ui";
import { ChatBackground } from "../components/ChatBackground";
import { colors as c } from "../theme";
import { api } from "../services/api";
import EventHangouts from "./EventHangouts";

type Message = {
  id: string;
  sequence: number;
  text: string;
  own: boolean;
  name: string;
  createdAt: string;
};
type Discussion = {
  title: string;
  startsAt: string;
  endsAt: string;
  groupMin?: number;
  groupMax?: number;
  messages: Message[];
  nextBefore: number | null;
};

const clock = (value: string) =>
  new Date(value).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
function dayLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export default function EventDiscussion() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const client = useQueryClient();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ id: string; text: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const atBottom = useRef(true);
  const discussion = useQuery({
    queryKey: ["event-discussion", eventId],
    queryFn: () =>
      api<Discussion>(`/experience-redemptions/events/${eventId}/discussion`),
    enabled: !!eventId,
    refetchInterval: 15000,
    refetchOnMount: "always",
  });
  const canShowMessages = discussion.isFetchedAfterMount && !discussion.error;
  const messages = canShowMessages
    ? [...(discussion.data?.messages ?? [])].sort(
        (a, b) => a.sequence - b.sequence,
      )
    : [];
  useEffect(() => {
    if (messages.length && atBottom.current)
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  async function send() {
    const value = message.trim();
    if (!value || busy) return;
    const item =
      pending.current?.text === value
        ? pending.current
        : {
            id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
            text: value,
          };
    pending.current = item;
    setBusy(true);
    setError("");
    try {
      await api(`/experience-redemptions/events/${eventId}/discussion`, {
        method: "POST",
        body: JSON.stringify({ text: item.text, clientId: item.id }),
      });
      pending.current = null;
      setMessage("");
      atBottom.current = true;
      await client.invalidateQueries({
        queryKey: ["event-discussion", eventId],
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Message could not be sent. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  const ready = !!message.trim() && !busy;
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: c.ivory }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : Platform.OS === "web"
              ? undefined
              : "height"
        }
      >
        <View style={s.header}>
          <IconButton
            icon="arrow-back"
            label="Go back"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/experiences")
            }
          />
          <View style={s.headerIcon}>
            <Ionicons name="restaurant" size={20} color={c.white} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={1}>
              {discussion.data?.title ?? "Event chat"}
            </Text>
            <Text style={text.muted} numberOfLines={1}>
              Event chat · people who joined
            </Text>
          </View>
        </View>

        {canShowMessages && discussion.data ? (
          <View style={s.hangouts}>
            <EventHangouts
              eventId={eventId}
              startsAt={discussion.data.startsAt}
              endsAt={discussion.data.endsAt}
              groupMin={discussion.data.groupMin}
              groupMax={discussion.data.groupMax}
            />
          </View>
        ) : null}

        <View style={s.banner}>
          <Ionicons name="people-outline" size={14} color={c.teal} />
          <Text style={s.bannerText}>
            Group chat · Everyone who joined can send messages
          </Text>
        </View>

        <ChatBackground>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            onScroll={(event) => {
              const e = event.nativeEvent;
              atBottom.current =
                e.contentSize.height -
                  e.contentOffset.y -
                  e.layoutMeasurement.height <
                100;
            }}
            scrollEventThrottle={100}
            contentContainerStyle={{ padding: 18, gap: 12, flexGrow: 1 }}
          >
            {discussion.isPending && (
              <ActivityIndicator color={c.teal} style={{ marginTop: 24 }} />
            )}
            {discussion.error ? (
              <Notice>{discussion.error.message}</Notice>
            ) : null}
            {canShowMessages && discussion.data?.nextBefore != null && (
              <Text style={s.note}>Showing the latest 50 messages</Text>
            )}
            {canShowMessages && messages.length === 0 && (
              <View style={s.empty}>
                <View style={s.emptyIcon}>
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={28}
                    color={c.coralBright}
                  />
                </View>
                <Text style={s.emptyTitle}>Start the conversation</Text>
                <Text style={[text.muted, { textAlign: "center" }]}>
                  Say hello to everyone who’s joining this event.
                </Text>
              </View>
            )}
            {messages.map((m, i) => {
              const newDay =
                i === 0 ||
                new Date(messages[i - 1].createdAt).toDateString() !==
                  new Date(m.createdAt).toDateString();
              return (
                <React.Fragment key={m.id}>
                  {newDay && (
                    <View style={s.dayPill}>
                      <Text style={s.dayText}>{dayLabel(m.createdAt)}</Text>
                    </View>
                  )}
                  <View
                    style={{
                      maxWidth: "88%",
                      alignSelf: m.own ? "flex-end" : "flex-start",
                      gap: 4,
                    }}
                  >
                    <View
                      style={[s.bubble, m.own ? s.bubbleOwn : s.bubbleOther]}
                    >
                      {!m.own && <Text style={s.sender}>{m.name}</Text>}
                      <Text
                        style={[
                          text.body,
                          { color: m.own ? c.white : c.charcoal },
                        ]}
                      >
                        {m.text}
                      </Text>
                    </View>
                    <Text
                      style={[
                        text.muted,
                        {
                          fontSize: 10,
                          alignSelf: m.own ? "flex-end" : "flex-start",
                        },
                      ]}
                    >
                      {clock(m.createdAt)}
                    </Text>
                  </View>
                </React.Fragment>
              );
            })}
          </ScrollView>
        </ChatBackground>

        {!!error && (
          <View style={{ paddingHorizontal: 16 }}>
            <Notice>{error}</Notice>
          </View>
        )}
        {canShowMessages ? (
          <View
            style={[
              s.composer,
              { paddingBottom: keyboard ? 12 : Math.max(insets.bottom, 12) },
            ]}
          >
            <View
              style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}
            >
              <TextInput
                accessibilityLabel="Event message"
                placeholder="Message the group…"
                placeholderTextColor={c.muted}
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={2000}
                style={s.input}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send message"
                disabled={!ready}
                onPress={() => void send()}
                style={[
                  s.send,
                  { backgroundColor: ready ? c.coralBright : "#DDCFC3" },
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={c.white} />
                ) : (
                  <Ionicons name="send" size={20} color={c.white} />
                )}
              </Pressable>
            </View>
            <Text style={[text.muted, { fontSize: 11, textAlign: "center" }]}>
              A selfie photo match is required to participate in group
              discussions.
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: {
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 16, fontWeight: "700", color: c.charcoal },
  hangouts: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 8,
    backgroundColor: "#E4EFEB",
  },
  bannerText: { fontSize: 12, color: c.teal },
  note: { textAlign: "center", fontSize: 12, color: c.muted },
  dayPill: {
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(23,79,84,0.08)",
  },
  dayText: { fontSize: 11, fontWeight: "700", color: c.teal },
  bubble: { padding: 14, borderRadius: 18, gap: 4 },
  bubbleOwn: { backgroundColor: c.coralBright, borderBottomRightRadius: 4 },
  bubbleOther: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderBottomLeftRadius: 4,
  },
  sender: { color: c.teal, fontWeight: "700", fontSize: 12 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 32,
    paddingVertical: 40,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#FBE4DB",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: c.charcoal },
  composer: {
    padding: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: c.line,
    backgroundColor: c.ivory,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 46,
    backgroundColor: "#F2E9E1",
    borderRadius: 20,
    padding: 14,
    color: c.charcoal,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
});
