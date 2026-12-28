import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  card,
  Empty,
  Header,
  IconButton,
  Notice,
  Screen,
  SegmentedToggle,
  text,
  useKeyboardVisible,
} from "../components/ui";
import { MemberPhoto } from "./LiveDiscover";
import { api, ApiError } from "../services/api";
import { useCurrentAccount } from "../services/account";
import { useOutbox } from "../services/outbox";
import { useManualRefresh } from "../services/manualRefresh";
import {
  attachmentLabel,
  attachmentUrl,
  formatChatTime,
  sendChatAttachment,
  sendChatMessage,
  newChatSubmissionId,
  type ChatMessage,
  type OutgoingAttachment,
  unmatch,
  useConversations,
  useThread,
  type ConversationSummary,
  type ConversationThread,
} from "../services/chat";
import { formatMonthYear } from "../components/profile";
import { colors as c } from "../theme";
import { useAppLayout } from "../components/layout";
import { ChatPlay, ChatPlayButton } from "./ChatPlay";
import { useMomentTray } from "../services/social";
import { PlanGroupList } from "./PlanGroupChat";
import { ChatBackground } from "../components/ChatBackground";
import {
  AttachButton,
  AttachTray,
  MessageAttachment,
  openDownload,
  PhotoViewer,
  useAttachmentPicker,
} from "../components/ChatAttachments";
import { usePlanGroups } from "../services/planGroups";

type ChatView = "direct" | "groups";
export function LiveChatList() {
  const manualRefresh = useManualRefresh();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<ChatView>(
    params.view === "groups" ? "groups" : "direct",
  );
  // Follow a `?view=` deep link when it changes, without an effect.
  const [linkedView, setLinkedView] = useState(params.view);
  if (params.view !== linkedView) {
    setLinkedView(params.view);
    if (params.view === "groups" || params.view === "direct")
      setView(params.view);
  }
  const query = useConversations();
  const groups = usePlanGroups();
  const moments = useMomentTray();
  const rows = query.data ?? [];
  const fresh = rows.filter((r) => !r.lastMessage);
  const threads = rows.filter((r) => r.lastMessage);
  const directUnread = query.totalUnread;
  const groupUnread = (groups.data ?? []).reduce(
    (sum, g) => sum + (g.unread || 0),
    0,
  );
  return (
    <Screen
      refreshing={manualRefresh.refreshing}
      onRefresh={() => manualRefresh.run(() => Promise.all([query.refetch(), groups.refetch()]))}
    >
      <Header
        title="Your conversations"
        subtitle={
          view === "direct"
            ? "A little hello goes a long way."
            : "Chats for the plans you're part of."
        }
      />
      <View style={{ marginTop: 4, marginBottom: 18 }}>
        <SegmentedToggle<ChatView>
          label="Conversation type"
          value={view}
          onChange={setView}
          options={[
            {
              value: "direct",
              label: "Direct Chats",
              icon: "chatbubble-ellipses-outline",
              badge: directUnread,
            },
            {
              value: "groups",
              label: "Plan Groups",
              icon: "people-outline",
              badge: groupUnread,
            },
          ]}
        />
      </View>
      {view === "groups" ? (
        <PlanGroupList />
      ) : query.isPending && query.fetchStatus !== "idle" ? (
        <ActivityIndicator color={c.teal} />
      ) : query.error ? (
        <Empty
          icon="chatbubbles-outline"
          title="Couldn't load conversations"
          description={query.error.message}
        >
          <Button onPress={() => void query.refetch()}>Try Again</Button>
        </Empty>
      ) : !rows.length ? (
        <Empty
          icon="chatbubbles-outline"
          title="Your next hello starts here"
          description="Direct chats open after a mutual match or an accepted plan request. Explore people and shared plans to make a connection."
        >
          <Button onPress={() => router.push("/(tabs)")}>Explore People</Button>
        </Empty>
      ) : (
        <>
          {!!fresh.length && (
            <>
              <View style={[s.row, { gap: 8, marginTop: 8, marginBottom: 14 }]}>
                <Ionicons name="sparkles" size={15} color={c.coralBright} />
                <Text style={text.label}>New connections</Text>
                <View style={s.countPill}>
                  <Text style={s.countText}>{fresh.length}</Text>
                </View>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 14, paddingRight: 8 }}
                style={{ marginHorizontal: -22, paddingHorizontal: 22 }}
              >
                {fresh.map((r) => (
                  <Pressable
                    key={r.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Start chatting with ${r.member.name}`}
                    onPress={() => router.push(`/conversation?id=${r.id}`)}
                    style={({ pressed }) => [
                      { alignItems: "center", width: 78 },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <LinearGradient
                      colors={
                        moments.data?.some(
                          (m) => m.author.id === r.member.id && !m.viewed,
                        )
                          ? [c.coralBright, "#FFB08F"]
                          : ["#D6C8BC", "#E9DCD1"]
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={s.freshRing}
                    >
                      <MemberPhoto
                        variant="avatar"
                        id={r.member.photoId ?? undefined}
                        style={s.fresh}
                      />
                    </LinearGradient>
                    <Text
                      numberOfLines={1}
                      style={[text.label, { fontSize: 12, marginTop: 7 }]}
                    >
                      {r.member.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          )}
          {!!threads.length && !!fresh.length && (
            <Text style={[text.label, { marginTop: 24, marginBottom: 6 }]}>
              Messages
            </Text>
          )}
          {threads.map((r) => (
            <ThreadRow key={r.id} row={r} />
          ))}
        </>
      )}
      {view === "direct" && !query.error && query.hasNextPage && (
        <Button
          variant="outline"
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        >
          More conversations
        </Button>
      )}
    </Screen>
  );
}
function ThreadRow({ row }: { row: ConversationSummary }) {
  const moments = useMomentTray();
  const hasMoment = moments.data?.some(
    (m) => m.author.id === row.member.id && new Date(m.expiresAt) > new Date(),
  );
  const unread = row.unread > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Conversation with ${row.member.name}${unread ? `, ${row.unread} unread` : ""}`}
      onPress={() => router.push(`/conversation?id=${row.id}`)}
      style={({ pressed }) => [
        card,
        s.thread,
        unread && { borderColor: "#F7B9A8" },
        pressed && { opacity: 0.75 },
      ]}
    >
      <MemberPhoto
        variant="avatar"
        id={row.member.photoId ?? undefined}
        style={[
          s.threadAvatar,
          hasMoment ? { borderWidth: 3, borderColor: c.coralBright } : {},
        ]}
      />
      <View style={{ flex: 1 }}>
        <View style={[s.row, { gap: 5 }]}>
          <Text style={[text.label, { flexShrink: 1 }]} numberOfLines={1}>
            {row.member.name}
          </Text>
          {row.member.identityVerified && (
            <Ionicons name="checkmark-circle" color="#1597F5" size={14} />
          )}
          <View style={{ flex: 1 }} />
          {row.lastMessage && (
            <Text style={[s.time, unread && { color: c.coralBright }]}>
              {formatChatTime(row.lastMessage.createdAt)}
            </Text>
          )}
        </View>
        <View style={[s.row, { gap: 8, marginTop: 4 }]}>
          <Text
            numberOfLines={1}
            style={[
              text.muted,
              { flex: 1 },
              unread && { color: c.charcoal, fontWeight: "600" },
            ]}
          >
            {row.lastMessage?.own ? "You: " : ""}
            {row.lastMessage ? attachmentLabel(row.lastMessage) : ""}
          </Text>
          {unread && (
            <View style={s.unread}>
              <Text style={s.unreadText}>
                {row.unread > 9 ? "9+" : row.unread}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const STARTERS = [
  "Hey! 👋",
  "Coffee this week?",
  "What does your perfect Sunday look like?",
];
export function LiveConversation({ id }: { id?: string }) {
  const layout = useAppLayout();
  const thread = useThread(id);
  const account = useCurrentAccount();
  const outbox = useOutbox("direct", id, account.data?.user._id);
  const client = useQueryClient();
  const [message, setMessage] = useState("");
  const [selectedMessage, setSelectedMessage] = useState<ChatMessage | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingText, setSendingText] = useState("");
  const [pendingClientId, setPendingClientId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [options, setOptions] = useState(false);
  const [playOpen, setPlayOpen] = useState(false);
  const [confirmUnmatch, setConfirmUnmatch] = useState(false);
  const picker = useAttachmentPicker(setError);
  const { pending, setPending } = picker;
  const [viewing, setViewing] = useState<string | null>(null);
  const submission = useRef<{
    text: string;
    attachment: OutgoingAttachment | null;
    clientId: string;
    replyTo?: string;
  } | null>(null);
  const [history, setHistory] = useState<{
    id: string;
    messages: ChatMessage[];
    next: string | null;
  } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const keepScroll = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const keyboard = useKeyboardVisible();
  // Home-indicator space is only needed while the keyboard is closed.
  const insets = useSafeAreaInsets();
  const bottom = keyboard ? 0 : insets.bottom;
  // A failed background refresh does not make previously loaded messages
  // unavailable. Explicit authorization failures must hide them immediately.
  const accessDenied = thread.error instanceof ApiError && [401, 403, 404].includes(thread.error.status);
  const data = accessDenied ? undefined : thread.data;
  useEffect(() => {
    if (!accessDenied || !id) return;
    // Remove both the latest page and locally loaded older messages so a later
    // render cannot expose them after the server has denied access.
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setHistory(null);
      setSelectedMessage(null);
      setReplyingTo(null);
      setViewing(null);
      client.setQueryData<ConversationThread | null>(["conversation", id], null);
    });
    return () => { cancelled = true; };
  }, [accessDenied, client, id]);
  const older = history?.id === id ? history : null;
  const allMessages = [
    ...new Map(
      [...(older?.messages ?? []), ...(data?.messages ?? [])].map((m) => [
        m.id,
        m,
      ]),
    ).values(),
  ].sort((a, b) => a.id.localeCompare(b.id));

  if (!data)
    return (
      <Screen>
        <Header back />
        {thread.isPending && !!id ? (
          <ActivityIndicator color={c.teal} />
        ) : (
          <Empty
            title="Conversation unavailable"
            description={
              thread.error?.message ?? "This conversation may have closed."
            }
          >
            <Button onPress={() => router.replace("/(tabs)/chat")}>
              Back to Chats
            </Button>
          </Empty>
        )}
      </Screen>
    );

  async function openFile(msg: ChatMessage) {
    if (!data) return;
    setError("");
    try {
      await openDownload(await attachmentUrl(data.id, msg.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open this file.");
    }
  }
  async function send(textToSend = message) {
    const body = textToSend.trim();
    if ((!body && !pending) || sending || !data) return;
    setSending(true);
    setError("");
    if (!pending) setSendingText(body);
    if (
      !submission.current ||
      submission.current.text !== body ||
      submission.current.attachment !== pending ||
      submission.current.replyTo !== replyingTo?.id
    )
      submission.current = {
        text: body,
        attachment: pending,
        replyTo: replyingTo?.id,
        clientId: newChatSubmissionId(),
      };
    if (!pending) setPendingClientId(submission.current.clientId);
    try {
      if (!pending && Platform.OS !== "web") {
        await outbox.enqueue({id:submission.current.clientId,kind:"direct",target:data.id,text:body,replyTo:submission.current.replyTo});
        setMessage(""); setReplyingTo(null); submission.current=null;
        return;
      }
      const sent = pending
        ? await sendChatAttachment(
            data.id,
            pending,
            body,
            submission.current.clientId,
            submission.current.replyTo,
          )
        : await sendChatMessage(data.id, body, submission.current.clientId, submission.current.replyTo);
      client.setQueryData<ConversationThread>(["conversation", data.id], (t) =>
        t && !t.messages.some((m) => m.id === sent.id)
          ? { ...t, messages: [...t.messages, sent] }
          : t,
      );
      setMessage("");
      setPending(null);
      setReplyingTo(null);
      submission.current = null;
      void client.invalidateQueries({ queryKey: ["conversations"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Message not sent. Try again.");
    } finally {
      setSendingText("");
      setPendingClientId(null);
      setSending(false);
    }
  }
  async function deleteMessage() {
    if (!data || !selectedMessage || sending) return;
    setSending(true);
    try {
      const deleted = await api<ChatMessage>(`/conversations/${data.id}/messages/${selectedMessage.id}`, { method: "DELETE" });
      client.setQueryData<ConversationThread>(["conversation", data.id], (t) => t ? { ...t, messages: t.messages.map((m) => m.id === deleted.id ? deleted : m) } : t);
      setHistory((h) => h ? { ...h, messages: h.messages.map((m) => m.id === deleted.id ? deleted : m) } : h);
      if (replyingTo?.id === deleted.id) setReplyingTo(null);
      setSelectedMessage(null);
      setConfirmDelete(false);
      void client.invalidateQueries({ queryKey: ["conversations"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the message.");
    } finally { setSending(false); }
  }
  async function loadOlder() {
    const before = older ? older.next : data?.nextBefore;
    if (!data || !before || loadingOlder) return;
    setLoadingOlder(true);
    setError("");
    keepScroll.current = true;
    try {
      const page = await api<ConversationThread>(
        `/conversations/${data.id}?before=${before}`,
      );
      setHistory((current) => ({
        id: data.id,
        messages: [
          ...page.messages,
          ...(current?.id === data.id ? current.messages : []),
          ...data.messages,
        ],
        next: page.nextBefore ?? null,
      }));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load earlier messages.",
      );
    } finally {
      setLoadingOlder(false);
    }
  }
  const member = data.member;

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{
        flex: 1,
        width: "100%",
        maxWidth: 1000,
        alignSelf: "center",
        backgroundColor: c.ivory,
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "web" ? undefined : "padding"}
        style={{ flex: 1 }}
      >
        <View style={s.topBar}>
          <IconButton
            icon="chevron-back"
            label="Go back"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/chat")
            }
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${member.name}'s profile`}
            onPress={() =>
              router.push(
                `${data.airportConnection ? "/airport-person" : "/person"}?id=${member.id}`,
              )
            }
            style={[s.row, { flex: 1, gap: 10 }]}
          >
            <MemberPhoto
              variant="avatar"
              id={member.photoId ?? undefined}
              style={s.headAvatar}
            />
            <View style={{ flex: 1 }}>
              <View style={[s.row, { gap: 4 }]}>
                <Text style={text.label} numberOfLines={1}>
                  {member.name}
                </Text>
                {member.identityVerified && (
                  <Ionicons name="checkmark-circle" color="#1597F5" size={14} />
                )}
              </View>
              <Text
                style={{ fontSize: 11, color: c.coralBright, marginTop: 2 }}
              >
                {data.activityConnection
                  ? "Connected over a plan"
                  : `Matched ${formatMonthYear(data.matchedAt) ?? ""}`}
              </Text>
            </View>
          </Pressable>
          <ChatPlayButton
            conversationId={data.id}
            open={playOpen}
            onToggle={() => setPlayOpen(!playOpen)}
          />
          <IconButton
            icon="ellipsis-horizontal"
            label="Conversation options"
            onPress={() => {
              setOptions(!options);
              setConfirmUnmatch(false);
            }}
          />
        </View>
        {options && (
          <View style={[card, s.menu]}>
            <MenuRow
              icon="person-circle-outline"
              label="View profile"
              onPress={() =>
                router.push(
                  `${data.airportConnection ? "/airport-person" : "/person"}?id=${member.id}`,
                )
              }
            />
            <MenuRow
              icon="shield-checkmark-outline"
              label="Safety & reporting"
              onPress={() =>
                router.push(
                  `/safety?target=${member.id}&conversation=${data.id}`,
                )
              }
            />
            {confirmUnmatch ? (
              <View style={{ padding: 14, gap: 10 }}>
                <Text style={text.body}>
                  Unmatch {member.name}? This conversation closes for both of
                  you and can’t be reopened.
                </Text>
                <View style={[s.row, { gap: 10 }]}>
                  <View style={{ flex: 1 }}>
                    <Button
                      variant="outline"
                      onPress={() => setConfirmUnmatch(false)}
                    >
                      Cancel
                    </Button>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      onPress={() =>
                        void unmatch(data.id)
                          .then(() =>
                            client.invalidateQueries({
                              queryKey: ["conversations"],
                            }),
                          )
                          .then(() => router.replace("/(tabs)/chat"))
                          .catch((e: Error) => setError(e.message))
                      }
                    >
                      Unmatch
                    </Button>
                  </View>
                </View>
              </View>
            ) : (
              <MenuRow
                icon="heart-dislike-outline"
                label="Unmatch"
                danger
                onPress={() => setConfirmUnmatch(true)}
              />
            )}
          </View>
        )}
        <ChatBackground>
          <ScrollView
            ref={scroll}
            onContentSizeChange={() => {
              if (!keepScroll.current)
                scroll.current?.scrollToEnd({ animated: true });
              keepScroll.current = false;
            }}
            contentContainerStyle={{ padding: 19, paddingTop: 24, flexGrow: 1 }}
          >
            {!!(older ? older.next : data.nextBefore) && (
              <Button
                variant="outline"
                loading={loadingOlder}
                onPress={() => void loadOlder()}
              >
                Earlier messages
              </Button>
            )}
            {!allMessages.length ? (
              <View style={s.intro}>
                <View style={s.introHeart}>
                  <Ionicons name="heart" size={26} color={c.white} />
                </View>
                <Text style={[text.title, { fontSize: 22, textAlign: "center" }]}>
                  {data.activityConnection
                    ? `A shared plan with ${member.name}`
                    : `You matched with ${member.name}!`}
                </Text>
                <Text style={[text.muted, { textAlign: "center" }]}>
                  Break the ice. Plans are more fun with a little hello first.
                </Text>
                {data.canSend && (
                  <View style={s.starters}>
                    {STARTERS.map((v) => (
                      <Pressable
                        key={v}
                        accessibilityRole="button"
                        disabled={sending}
                        onPress={() => void send(v)}
                        style={({ pressed }) => [
                          s.starter,
                          pressed && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={{ color: c.teal, fontSize: 13 }}>{v}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            ) : (
              <>
                <Text style={s.dayNote}>
                  {data.activityConnection ? "SHARED PLAN" : "YOU MATCHED"} ·{" "}
                  {formatChatTime(data.matchedAt).toUpperCase()}
                </Text>
                {allMessages.map((msg) => (
                  <View
                    key={msg.id}
                    style={[
                      s.bubbleRow,
                      {
                        alignSelf: msg.own ? "flex-end" : "flex-start",
                        maxWidth: Math.min(560, layout.width * 0.86),
                      },
                    ]}
                  >
                    {!msg.own && (
                      <MemberPhoto
                        variant="avatar"
                        id={member.photoId ?? undefined}
                        style={s.bubbleAvatar}
                      />
                    )}
                    <View style={{ flexShrink: 1 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={msg.deleted ? "Deleted message" : "Message actions"}
                        disabled={!!msg.deleted || !!msg.gameEvent}
                        onPress={() => { setSelectedMessage(msg); setConfirmDelete(false); }}
                        onLongPress={() => { setSelectedMessage(msg); setConfirmDelete(false); }}
                        style={[
                          s.bubble,
                          msg.own
                            ? {
                                backgroundColor: c.coralBright,
                                borderBottomRightRadius: 5,
                              }
                            : {
                                backgroundColor: c.white,
                                borderWidth: 1,
                                borderColor: c.line,
                                borderTopLeftRadius: 5,
                              },
                          msg.attachment?.kind === "image" && s.imageBubble,
                        ]}
                      >
                        {!!msg.replyToId && (
                          <Text numberOfLines={2} style={{ color: msg.own ? c.white : c.teal, fontSize: 12, marginBottom: 6 }}>
                            ↪ {(() => { const original = allMessages.find((m) => m.id === msg.replyToId); return original ? attachmentLabel(original) : "Earlier message"; })()}
                          </Text>
                        )}
                        {!!msg.attachment && (
                          <MessageAttachment
                            attachment={msg.attachment}
                            own={msg.own}
                            onOpenPhoto={setViewing}
                            onOpenFile={() => void openFile(msg)}
                            onLongPress={() => {
                              setSelectedMessage(msg);
                              setConfirmDelete(false);
                            }}
                          />
                        )}
                        {!!msg.text && (
                          <Text
                            style={[
                              {
                                color: msg.own ? c.white : c.charcoal,
                                fontSize: 14,
                                lineHeight: 21,
                              },
                              msg.attachment?.kind === "image" && {
                                paddingHorizontal: 10,
                                paddingTop: 8,
                                paddingBottom: 4,
                              },
                              msg.attachment?.kind === "file" && { marginTop: 8 },
                            ]}
                          >
                            {msg.text}
                          </Text>
                        )}
                        {!!msg.socialMomentId && (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Open shared Moment"
                            onPress={() =>
                              router.push(`/moment?id=${msg.socialMomentId}`)
                            }
                            style={{ paddingVertical: 10 }}
                          >
                            <Text
                              style={{
                                color: msg.own ? c.white : c.teal,
                                textDecorationLine: "underline",
                              }}
                            >
                              Open Moment · available for 24 hours
                            </Text>
                          </Pressable>
                        )}
                      </Pressable>
                      <Text
                        style={[
                          s.meta,
                          { alignSelf: msg.own ? "flex-end" : "flex-start" },
                        ]}
                      >
                        {formatChatTime(msg.createdAt)}
                        {msg.own && !msg.deleted ? (msg.readAt ? " · Read" : msg.deliveredAt ? " · Delivered" : " · Sent") : ""}
                      </Text>
                      {!msg.own && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Report this message"
                          onPress={() =>
                            router.push(
                              `/safety?target=${member.id}&conversation=${data.id}&message=${msg.id}`,
                            )
                          }
                          style={{ paddingVertical: 8 }}
                        >
                          <Text style={[text.muted, { fontSize: 11 }]}>
                            Report message
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}
              </>
            )}
            {!!sendingText && !outbox.items.some((item) => item.id === pendingClientId) && !allMessages.some((item) => item.clientId && item.clientId === pendingClientId) && <View style={[s.bubbleRow, { alignSelf: "flex-end", maxWidth: Math.min(560, layout.width * 0.86) }]}><View style={{ flexShrink: 1 }}><View style={[s.bubble, { backgroundColor: c.coralBright, borderBottomRightRadius: 5 }]}><Text style={{ color: c.white, fontSize: 14, lineHeight: 21 }}>{sendingText}</Text></View><Text style={[s.meta, { alignSelf: "flex-end" }]}>Sending…</Text></View></View>}
            {outbox.items.filter((item) => !allMessages.some((message) => message.clientId === item.id)).map((item) => <View key={item.id} style={[s.bubbleRow,{alignSelf:"flex-end",maxWidth:Math.min(560,layout.width*0.86)}]}><View style={{flexShrink:1}}><View style={[s.bubble,{backgroundColor:c.coralBright,borderBottomRightRadius:5}]}><Text style={{color:c.white,fontSize:14,lineHeight:21}}>{item.text}</Text></View><Text style={[s.meta,{alignSelf:"flex-end"}]}>{item.status === "failed" ? "Could not send" : "Waiting to send"}</Text>{item.status === "failed" && <View style={{flexDirection:"row",gap:12,justifyContent:"flex-end"}}><Pressable onPress={()=>void outbox.retry(item.id)}><Text style={text.label}>Retry</Text></Pressable><Pressable onPress={()=>void outbox.discard(item.id)}><Text style={text.label}>Remove</Text></Pressable></View>}</View></View>)}
            <ChatPlay
              conversationId={data.id}
              canSend={data.canSend}
              name={member.name}
              open={playOpen}
              onOpen={() => setPlayOpen(true)}
              onClose={() => setPlayOpen(false)}
            />
          </ScrollView>
        </ChatBackground>
        {thread.error && !accessDenied ? <Text accessibilityRole="alert" style={s.error}>Could not refresh messages. Showing your last loaded conversation.</Text> : null}
        {outbox.error ? <Text accessibilityRole="alert" style={s.error}>Could not load queued messages. Check device storage and retry.</Text> : null}
        {!!error && (
          <Text accessibilityRole="alert" style={s.error}>
            {error}
          </Text>
        )}
        {data.canSend && <AttachTray picker={picker} />}
        {data.canSend && replyingTo && (
          <View style={[s.pending, { paddingHorizontal: 16, paddingVertical: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text style={text.label}>Replying to {replyingTo.own ? "yourself" : member.name}</Text>
              <Text numberOfLines={1} style={text.muted}>{attachmentLabel(replyingTo)}</Text>
            </View>
            <IconButton icon="close-circle" label="Cancel reply" onPress={() => setReplyingTo(null)} />
          </View>
        )}
        {data.canSend ? (
          <View style={[s.composer, { paddingBottom: 12 + bottom }]}>
            <AttachButton picker={picker} disabled={sending} />
            <View style={s.inputWrap}>
              <TextInput
                accessibilityLabel="Message"
                placeholder={
                  pending ? "Add a message…" : `Message ${member.name}…`
                }
                placeholderTextColor={c.muted}
                value={message}
                onChangeText={setMessage}
                maxLength={2000}
                multiline
                onSubmitEditing={() => void send()}
                submitBehavior="submit"
                style={s.input}
              />
              <Pressable
                accessibilityLabel="Add a smile"
                onPress={() => setMessage((v) => `${v}🙂`)}
              >
                <Ionicons name="happy-outline" color={c.muted} size={21} />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              disabled={(!message.trim() && !pending) || sending}
              onPress={() => void send()}
              style={({ pressed }) => [
                s.send,
                !message.trim() && !pending && { backgroundColor: "#E9DDD3" },
                pressed && { opacity: 0.7 },
              ]}
            >
              {sending ? (
                <ActivityIndicator color={c.white} size="small" />
              ) : (
                <Ionicons name="paper-plane" size={19} color={c.white} />
              )}
            </Pressable>
          </View>
        ) : (
          <View style={{ padding: 15, paddingBottom: 15 + bottom }}>
            <Notice>
              {data.airportPaused
                ? "Your airport visit together ended. Both choose Stay connected to keep chatting."
                : data.waitingForOwner
                  ? "The activity owner will send the first message. You can reply once they say hello."
                  : "Messaging is restricted on your account. Contact support to appeal."}
            </Notice>
          </View>
        )}
      </KeyboardAvoidingView>
      <Modal visible={!!selectedMessage} transparent animationType="fade" onRequestClose={() => { setSelectedMessage(null); setConfirmDelete(false); }}>
        <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.45)" }}>
          <View style={{ backgroundColor: c.white, borderRadius: 18, padding: 18 }}>
            <Text style={[text.label, { marginBottom: 10 }]}>{confirmDelete ? "Delete this message for everyone?" : "Message options"}</Text>
            {confirmDelete ? (
              <MenuRow icon="trash-outline" label={sending ? "Deleting…" : "Delete for everyone"} danger onPress={() => void deleteMessage()} />
            ) : (
              <>
                {data.canSend && <MenuRow icon="return-up-back-outline" label="Reply" onPress={() => { setReplyingTo(selectedMessage); setSelectedMessage(null); }} />}
                {selectedMessage?.own && <MenuRow icon="trash-outline" label="Delete" danger onPress={() => setConfirmDelete(true)} />}
              </>
            )}
            <MenuRow icon="close-outline" label="Cancel" onPress={() => { setSelectedMessage(null); setConfirmDelete(false); }} />
          </View>
        </View>
      </Modal>
      <PhotoViewer path={viewing} onClose={() => setViewing(null)} />
    </SafeAreaView>
  );
}
function MenuRow({
  icon,
  label,
  danger,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const color = danger ? "#A83229" : c.teal;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.menuRow,
        pressed && { backgroundColor: c.soft },
      ]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text style={{ color, fontWeight: "600", flex: 1 }}>{label}</Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 9,
    backgroundColor: c.coralBright,
  },
  countText: { color: c.white, fontSize: 11, fontWeight: "700" },
  freshRing: { padding: 3, borderRadius: 40 },
  fresh: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: c.ivory,
  },
  thread: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    padding: 13,
    marginTop: 10,
  },
  threadAvatar: { width: 54, height: 54, borderRadius: 27 },
  time: { fontSize: 11, color: c.muted },
  unread: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: c.coralBright,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadText: { color: c.white, fontSize: 11, fontWeight: "700" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1E6DD",
  },
  headAvatar: { width: 42, height: 42, borderRadius: 21 },
  menu: {
    marginHorizontal: 16,
    marginTop: 10,
    paddingVertical: 4,
    overflow: "hidden",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  intro: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 12,
  },
  introHeart: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.coralBright,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  starters: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 12,
  },
  starter: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: "#FCF1E8",
    borderWidth: 1,
    borderColor: "#F2C4B2",
  },
  dayNote: {
    textAlign: "center",
    color: c.muted,
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: 22,
  },
  bubbleRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    maxWidth: "86%",
    marginBottom: 14,
    gap: 8,
  },
  bubbleAvatar: { width: 28, height: 28, borderRadius: 14 },
  bubble: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  meta: { fontSize: 10, color: c.muted, marginTop: 4, paddingHorizontal: 6 },
  imageBubble: { padding: 4, overflow: "hidden" },
  pending: { flexDirection: "row", alignItems: "center", gap: 12 },
  error: { color: "#A83229", paddingHorizontal: 18, paddingBottom: 6 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: "#F1E6DD",
  },
  inputWrap: {
    flexDirection: "row",
    flex: 1,
    borderRadius: 22,
    backgroundColor: "#F3EAE3",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    color: c.charcoal,
    fontSize: 14,
    paddingTop: 13,
    paddingBottom: 13,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: c.coralBright,
    alignItems: "center",
    justifyContent: "center",
  },
});
