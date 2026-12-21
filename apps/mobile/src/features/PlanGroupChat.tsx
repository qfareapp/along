import { useCurrentAccount } from "../services/account";
import { useOutbox } from "../services/outbox";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Empty,
  Header,
  IconButton,
  Notice,
  Screen,
  card,
  text,
  useKeyboardVisible,
} from "../components/ui";
import { api, ApiError } from "../services/api";
import {
  attachmentLabel,
  formatChatTime,
  groupAttachmentUrl,
  newChatSubmissionId,
  sendGroupAttachment,
  type OutgoingAttachment,
} from "../services/chat";
import {
  usePlanGroups,
  usePlanGroupThread,
  type GroupMessage,
  type GroupMode,
  type PlanGroupSummary,
  type PlanGroupThread,
} from "../services/planGroups";
import { colors as c } from "../theme";
import { GroupMessageTools } from "./GroupMessageTools";
import { ChatBackground } from "../components/ChatBackground";
import {
  AttachButton,
  AttachTray,
  MessageAttachment,
  openDownload,
  PhotoViewer,
  useAttachmentPicker,
} from "../components/ChatAttachments";

export function PlanGroupList() {
  const query = usePlanGroups();
  if (query.isPending && query.fetchStatus !== "idle")
    return <ActivityIndicator color={c.teal} style={{ marginTop: 24 }} />;
  if (query.isError)
    return (
      <Empty
        icon="people-outline"
        title="Couldn't load plan groups"
        description="Check your connection and try again."
      >
        <Button onPress={() => void query.refetch()}>Try Again</Button>
      </Empty>
    );
  if (!query.data?.length)
    return (
      <Empty
        icon="people-outline"
        title="No plan groups yet"
        description="When you host a plan or your request to join one is accepted, its group chat appears here."
      >
        <Button onPress={() => router.push("/(tabs)/plans")}>
          Browse Plans
        </Button>
      </Empty>
    );
  return (
    <View style={{ gap: 12 }}>
      {query.data.map((group) => {
        const unread = group.unread > 0;
        return (
          <Pressable
            key={group.id}
            accessibilityRole="button"
            accessibilityLabel={`Group chat: ${group.title}${unread ? `, ${group.unread} unread` : ""}`}
            onPress={() => router.push(`/plan-group?id=${group.id}`)}
            style={({ pressed }) => [
              card,
              {
                padding: 14,
                flexDirection: "row",
                gap: 12,
                alignItems: "center",
              },
              unread && { borderColor: "#F7B9A8" },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View
              style={{
                backgroundColor: "#DDECE8",
                width: 52,
                height: 52,
                borderRadius: 18,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons
                name={
                  group.messagingMode === "organiser_only"
                    ? "megaphone"
                    : "people"
                }
                size={24}
                color={c.teal}
              />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Text style={[text.label, { flex: 1 }]} numberOfLines={1}>
                  {group.title}
                </Text>
                {group.lastMessage?.createdAt && (
                  <Text
                    style={{
                      fontSize: 11,
                      color: unread ? c.coralBright : c.muted,
                    }}
                  >
                    {formatChatTime(group.lastMessage.createdAt)}
                  </Text>
                )}
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Text
                  style={[
                    text.muted,
                    { flex: 1 },
                    unread && { color: c.charcoal, fontWeight: "600" },
                  ]}
                  numberOfLines={1}
                >
                  {group.lastMessage
                    ? attachmentLabel(group.lastMessage)
                    : "No messages yet"}
                </Text>
                {unread && (
                  <View
                    style={{
                      minWidth: 22,
                      height: 22,
                      paddingHorizontal: 6,
                      borderRadius: 11,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: c.coralBright,
                    }}
                  >
                    <Text
                      style={{
                        color: c.white,
                        fontWeight: "700",
                        fontSize: 11,
                      }}
                    >
                      {group.unread > 99 ? "99+" : group.unread}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[text.muted, { fontSize: 11 }]}>
                {group.memberCount} members
                {group.messagingMode === "organiser_only"
                  ? " · Announcements only"
                  : ""}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function PlanGroupChat() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const account = useCurrentAccount();
  const outbox = useOutbox("group", id, account.data?.user._id);
  const [focused, setFocused] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener("change", setAppState);
    return () => subscription.remove();
  }, []);
  const active = focused && appState === "active";
  const query = usePlanGroupThread(id, active);
  const client = useQueryClient();
  const [draft, setDraft] = useState("");
  const [sendingText, setSendingText] = useState("");
  const [pendingClientId, setPendingClientId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<GroupMessage | null>(null);
  const [sending, setSending] = useState(false),
    [settingsBusy, setSettingsBusy] = useState(false);
  const [error, setError] = useState(""),
    [settings, setSettings] = useState(false);
  const picker = useAttachmentPicker(setError);
  const [viewing, setViewing] = useState<string | null>(null);
  const [older, setOlder] = useState<{
    messages: GroupMessage[];
    nextBefore: number | null;
    visibilityKey?: string;
  } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const submission = useRef<{
    text: string;
    attachment: OutgoingAttachment | null;
    clientId: string;
    replyTo?: string;
  } | null>(null);
  const lastMarked = useRef(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const atBottom = useRef(true);
  const insets = useSafeAreaInsets(),
    keyboard = useKeyboardVisible();
  const data = query.data;
  const visibleOlder =
    older?.visibilityKey === data?.visibilityKey ? older : null;
  const messages = useMemo(
    () =>
      [
        ...new Map(
          [...(visibleOlder?.messages ?? []), ...(data?.messages ?? [])].map(
            (message) => [message.sequence, message],
          ),
        ).values(),
      ].sort((a, b) => a.sequence - b.sequence),
    [visibleOlder, data?.messages],
  );
  useEffect(() => { lastMarked.current = 0; }, [id]);
  useEffect(() => {
    const throughSequence = data?.lastSequence ?? 0;
    if (!active || throughSequence <= Math.max(lastMarked.current, data?.lastReadSequence ?? 0)) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const markRead = () => {
      void api(`/plan-groups/${id}/read`, {
        method: "POST",
        body: JSON.stringify({ throughSequence }),
      }).then(() => {
        if (cancelled) return;
        lastMarked.current = Math.max(lastMarked.current, throughSequence);
        client.setQueryData<PlanGroupSummary[]>(["plan-groups"], (groups) =>
          groups?.map((group) => group.id === id
            ? { ...group, unread: group.lastSequence <= throughSequence ? 0 : group.unread, lastReadSequence: Math.max(group.lastReadSequence, throughSequence) }
            : group),
        );
      }).catch(() => {
        if (!cancelled) retryTimer = setTimeout(markRead, 60000);
      });
    };
    markRead();
    return () => { cancelled = true; if (retryTimer) clearTimeout(retryTimer); };
  }, [active, data?.lastSequence, data?.lastReadSequence, id, client]);
  async function send() {
    const body = draft.trim();
    const file = picker.pending;
    if (!data?.canSend || (!body && !file) || sending) return;
    setSending(true);
    setError("");
    if (!file) setSendingText(body);
    // Reuse the same id when retrying unchanged content, so it posts only once.
    if (
      !submission.current ||
      submission.current.text !== body ||
      submission.current.attachment !== file ||
      submission.current.replyTo !== replyTo?.id
    )
      submission.current = {
        text: body,
        attachment: file,
        replyTo: replyTo?.id,
        clientId: newChatSubmissionId(),
      };
    const { clientId, replyTo: replyId } = submission.current;
    if (!file) setPendingClientId(clientId);
    try {
      if (!file && Platform.OS !== "web") {
        await outbox.enqueue({id:clientId,kind:"group",target:id,text:body,replyTo:replyId});
        setDraft((current) => current.trim() === body ? "" : current); submission.current=null; setReplyTo(null); atBottom.current=true;
        return;
      }
      const sent = file
        ? await sendGroupAttachment(id, file, body, clientId, replyId)
        : await api<GroupMessage>(`/plan-groups/${id}/messages`, {
            method: "POST",
            body: JSON.stringify({ text: body, clientId, replyTo: replyId }),
          });
      client.setQueryData<PlanGroupThread>(["plan-group", id], (current) =>
        current && !current.messages.some((message) => message.id === sent.id)
          ? { ...current, messages: [...current.messages, sent], lastSequence: Math.max(current.lastSequence, sent.sequence) }
          : current,
      );
      setDraft((current) => (current.trim() === body ? "" : current));
      picker.setPending((current) => (current === file ? null : current));
      submission.current = null;
      setReplyTo(null);
      atBottom.current = true;
      void client.invalidateQueries({ queryKey: ["plan-groups"] });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Message not sent. Your draft is saved.",
      );
      void query.refetch();
    } finally {
      setSendingText("");
      setPendingClientId(null);
      setSending(false);
    }
  }
  async function openFile(message: GroupMessage) {
    setError("");
    try {
      await openDownload(await groupAttachmentUrl(id, message.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open this file.");
    }
  }
  async function changeMode(messagingMode: GroupMode) {
    if (!data?.isOrganiser || settingsBusy) return;
    setSettingsBusy(true);
    setError("");
    try {
      await api(`/plan-groups/${id}/settings`, {
        method: "PATCH",
        body: JSON.stringify({ messagingMode }),
      });
      await query.refetch();
      void client.invalidateQueries({ queryKey: ["plan-groups"] });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not change permissions.",
      );
    } finally {
      setSettingsBusy(false);
    }
  }
  async function removeMember() {
    if (!data?.isOrganiser || !removeTarget || settingsBusy) return;
    setSettingsBusy(true);
    setError("");
    try {
      await api(`/plan-groups/${id}/members/${removeTarget.id}`, {
        method: "DELETE",
      });
      setRemoveTarget(null);
      await query.refetch();
      void client.invalidateQueries({ queryKey: ["plan-groups"] });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not remove this member.",
      );
    } finally {
      setSettingsBusy(false);
    }
  }
  async function loadOlder() {
    const before = visibleOlder ? visibleOlder.nextBefore : data?.nextBefore;
    if (!before || loadingOlder) return;
    setLoadingOlder(true);
    setError("");
    atBottom.current = false;
    try {
      const page = await api<PlanGroupThread>(
        `/plan-groups/${id}?before=${before}`,
      );
      setOlder((current) => ({
        messages: [
          ...page.messages,
          ...(current?.visibilityKey === page.visibilityKey
            ? (current?.messages ?? [])
            : []),
        ],
        nextBefore: page.nextBefore,
        visibilityKey: page.visibilityKey,
      }));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load earlier messages.",
      );
    } finally {
      setLoadingOlder(false);
    }
  }
  const accessDenied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  if (!data || accessDenied)
    return (
      <Screen>
        <Header title="Plan group" back />
        {query.isPending ? (
          <ActivityIndicator color={c.teal} />
        ) : (
          <Empty
            title="Group chat unavailable"
            description={
              query.error?.message ??
              "Only the organiser and selected attendees can open this chat."
            }
          >
            <Button onPress={() => void query.refetch()}>Try again</Button>
          </Empty>
        )}
      </Screen>
    );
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
        <View
          style={{
            padding: 12,
            flexDirection: "row",
            alignItems: "center",
            borderBottomWidth: 1,
            borderBottomColor: c.line,
            gap: 6,
          }}
        >
          <IconButton
            icon="arrow-back"
            label="Go back"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/chat?view=groups")
            }
          />
          <View style={{ flex: 1 }}>
            <Text style={text.label} numberOfLines={1}>
              {data.title}
            </Text>
            <Text style={text.muted}>
              {data.memberCount} members
              {data.isOrganiser ? " · You are the organiser" : ""}
            </Text>
          </View>
          <IconButton
            icon="people-outline"
            label="Group members and settings"
            onPress={() => setSettings(!settings)}
          />
          <IconButton
            icon={
              data.muted ? "notifications-off-outline" : "notifications-outline"
            }
            label={data.muted ? "Unmute event chat" : "Mute event chat"}
            onPress={() => {
              void api(`/plan-groups/${id}/preferences`, {
                method: "PATCH",
                body: JSON.stringify({ muted: !data.muted }),
              })
                .then(() => query.refetch())
                .catch((e) =>
                  setError(
                    e instanceof Error
                      ? e.message
                      : "Could not change notification settings.",
                  ),
                );
            }}
          />
        </View>
        {settings && (
          <ScrollView
            style={{ maxHeight: 310, backgroundColor: c.white }}
            contentContainerStyle={{ padding: 18, gap: 12 }}
          >
            <Text style={text.label}>Group members</Text>
            {data.members.map((member) => (
              <View key={member.id} style={{ gap: 10 }}>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <Text style={[text.body, { flex: 1 }]}>{member.name}</Text>
                  {!member.own && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Report or block ${member.name}`}
                      onPress={() =>
                        router.push(
                          `/safety?target=${member.id}&group=${data.id}`,
                        )
                      }
                      style={{ paddingVertical: 12 }}
                    >
                      <Text style={{ color: c.teal }}>Safety</Text>
                    </Pressable>
                  )}
                  {member.isOrganiser && (
                    <Text style={{ color: c.teal, fontWeight: "700" }}>
                      Organiser · Admin
                    </Text>
                  )}
                  {data.isOrganiser && !member.isOrganiser && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${member.name} from group`}
                      disabled={settingsBusy}
                      onPress={() => {
                        setError("");
                        setRemoveTarget(member);
                      }}
                      style={{
                        minHeight: 44,
                        justifyContent: "center",
                        paddingHorizontal: 8,
                      }}
                    >
                      <Text style={{ color: "#BA4034", fontWeight: "700" }}>
                        Remove
                      </Text>
                    </Pressable>
                  )}
                </View>
                {data.isOrganiser && removeTarget?.id === member.id && (
                  <View style={{ gap: 10 }}>
                    <Text style={text.label}>
                      Remove {removeTarget.name} from the group?
                    </Text>
                    <Text style={text.muted}>
                      They will lose access to this chat. Their place on the
                      plan stays unchanged.
                    </Text>
                    <Button
                      variant="coral"
                      loading={settingsBusy}
                      disabled={settingsBusy}
                      onPress={() => void removeMember()}
                    >
                      Confirm removal
                    </Button>
                    <Button
                      variant="outline"
                      disabled={settingsBusy}
                      onPress={() => setRemoveTarget(null)}
                    >
                      Cancel
                    </Button>
                  </View>
                )}
              </View>
            ))}
            <Text style={text.muted}>
              Selected attendees are added automatically when their plan request
              is accepted.
            </Text>
            {data.isOrganiser && (
              <>
                <Text style={text.label}>Who can send messages?</Text>
                <Button
                  variant={
                    data.messagingMode === "everyone" ? "primary" : "outline"
                  }
                  disabled={settingsBusy || data.messagingMode === "everyone"}
                  onPress={() => void changeMode("everyone")}
                >
                  Everyone can message
                </Button>
                <Button
                  variant={
                    data.messagingMode === "organiser_only"
                      ? "primary"
                      : "outline"
                  }
                  disabled={
                    settingsBusy || data.messagingMode === "organiser_only"
                  }
                  onPress={() => void changeMode("organiser_only")}
                >
                  Only organiser can message
                </Button>
              </>
            )}
            <Button
              variant="outline"
              onPress={() => router.push(`/activity?id=${data.activityId}`)}
            >
              View plan
            </Button>
          </ScrollView>
        )}
        <View
          style={{
            paddingHorizontal: 18,
            paddingVertical: 8,
            backgroundColor: "#E4EFEB",
          }}
        >
          <Text style={{ fontSize: 12, color: c.teal }}>
            {data.messagingMode === "organiser_only"
              ? "Announcements · Only the organiser can send messages"
              : "Group chat · Everyone can send messages"}
          </Text>
        </View>
        <ChatBackground>
          <ScrollView
            ref={scroll}
            onScroll={(event) => {
              const e = event.nativeEvent;
              atBottom.current =
                e.contentSize.height -
                  e.contentOffset.y -
                  e.layoutMeasurement.height <
                100;
            }}
            scrollEventThrottle={100}
            onContentSizeChange={() => {
              if (atBottom.current)
                scroll.current?.scrollToEnd({ animated: true });
            }}
            contentContainerStyle={{ padding: 18, gap: 12, flexGrow: 1 }}
          >
            {(visibleOlder ? visibleOlder.nextBefore : data.nextBefore) !=
              null && (
              <Button
                variant="outline"
                loading={loadingOlder}
                onPress={() => void loadOlder()}
              >
                Load earlier messages
              </Button>
            )}
            {messages.map((message) =>
              message.kind !== "message" ? (
                <Text
                  key={message.id}
                  style={[
                    text.muted,
                    { textAlign: "center", fontSize: 12, paddingVertical: 6 },
                  ]}
                >
                  {message.text}
                </Text>
              ) : (
                <View
                  key={message.id}
                  style={{
                    maxWidth: "88%",
                    alignSelf: message.own ? "flex-end" : "flex-start",
                    gap: 4,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Message from ${message.sender.name}. ${message.text}. Tap for actions.`}
                    disabled={!!message.deleted}
                    onPress={() => setSelectedMessage(message)}
                    onLongPress={() => setSelectedMessage(message)}
                    style={{
                      padding:
                        message.attachment?.kind === "image" ? 4 : 14,
                      borderRadius: 18,
                      borderBottomRightRadius: message.own ? 4 : 18,
                      backgroundColor: message.own ? c.coralBright : c.white,
                      borderWidth: message.own ? 0 : 1,
                      borderColor: c.line,
                      gap: 6,
                    }}
                  >
                    {!message.own && (
                      <Text
                        style={[
                          { color: c.teal, fontWeight: "700", fontSize: 12 },
                          message.attachment?.kind === "image" && {
                            paddingHorizontal: 10,
                            paddingTop: 6,
                          },
                        ]}
                      >
                        {message.sender.name}
                        {message.sender.isOrganiser ? " · Organiser" : ""}
                      </Text>
                    )}
                    {(message.pinned || !!message.reply) && (
                      <Text
                        style={[
                          text.body,
                          { color: message.own ? c.white : c.charcoal },
                          message.attachment?.kind === "image" && {
                            paddingHorizontal: 10,
                            paddingTop: 6,
                          },
                        ]}
                      >
                        {message.pinned ? "Pinned announcement" : ""}
                        {message.pinned && message.reply ? "\n" : ""}
                        {message.reply
                          ? `${message.reply.name}: ${message.reply.text}`
                          : ""}
                      </Text>
                    )}
                    {!!message.attachment && (
                      <MessageAttachment
                        attachment={message.attachment}
                        own={message.own}
                        onOpenPhoto={setViewing}
                        onOpenFile={() => void openFile(message)}
                        onLongPress={() => setSelectedMessage(message)}
                      />
                    )}
                    {!!message.text && (
                      <Text
                        style={[
                          text.body,
                          { color: message.own ? c.white : c.charcoal },
                          message.attachment?.kind === "image" && {
                            paddingHorizontal: 10,
                            paddingBottom: 6,
                          },
                        ]}
                      >
                        {message.text}
                      </Text>
                    )}
                  </Pressable>
                  <Text
                    style={[
                      text.muted,
                      {
                        fontSize: 10,
                        alignSelf: message.own ? "flex-end" : "flex-start",
                      },
                    ]}
                  >
                    {formatChatTime(message.createdAt)}
                    {message.own && message.kind === "message" && !message.deleted
                      ? message.readByCount ? ` · Read by ${message.readByCount}` : " · Sent"
                      : ""}
                  </Text>
                  {!!message.reactions?.length && (
                    <Text style={text.muted}>
                      {message.reactions.map((r) => `${r.emoji} ${r.count}`).join("  ")}
                    </Text>
                  )}
                  {!message.own && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Report message from ${message.sender.name}`}
                      onPress={() =>
                        router.push(
                          `/safety?target=${message.sender.id}&group=${data.id}&groupMessage=${message.id}`,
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
              ),
            )}
            {!!sendingText && !outbox.items.some((item) => item.id === pendingClientId) && !messages.some((item) => item.clientId && item.clientId === pendingClientId) && <View style={{maxWidth:"88%",alignSelf:"flex-end",gap:4}}><View style={{padding:14,borderRadius:18,borderBottomRightRadius:4,backgroundColor:c.coralBright}}><Text style={[text.body,{color:c.white}]}>{sendingText}</Text></View><Text style={[text.muted,{fontSize:10,alignSelf:"flex-end"}]}>Sending…</Text></View>}
            {outbox.items.filter((item) => !messages.some((message) => message.clientId === item.id)).map((item) => <View key={item.id} style={{maxWidth:"88%",alignSelf:"flex-end",gap:4}}><View style={{padding:14,borderRadius:18,borderBottomRightRadius:4,backgroundColor:c.coralBright}}><Text style={[text.body,{color:c.white}]}>{item.text}</Text></View><Text style={[text.muted,{fontSize:10,alignSelf:"flex-end"}]}>{item.status === "failed" ? "Could not send" : "Waiting to send"}</Text>{item.status === "failed" && <View style={{flexDirection:"row",gap:12,justifyContent:"flex-end"}}><Pressable onPress={()=>void outbox.retry(item.id)}><Text style={text.label}>Retry</Text></Pressable><Pressable onPress={()=>void outbox.discard(item.id)}><Text style={text.label}>Remove</Text></Pressable></View>}</View>)}
          </ScrollView>
        </ChatBackground>
        {query.isError && data ? <View style={{ paddingHorizontal: 16 }}><Notice>Could not refresh messages. Showing the last available conversation.</Notice></View> : null}
        {outbox.error ? <View style={{ paddingHorizontal: 16 }}><Notice>Could not load queued messages. Check device storage and retry.</Notice></View> : null}
        {!!error && (
          <View style={{ paddingHorizontal: 16 }}>
            <Notice>{error}</Notice>
          </View>
        )}
        <View
          style={{
            padding: 12,
            paddingBottom: keyboard ? 12 : Math.max(insets.bottom, 12),
            borderTopWidth: 1,
            borderTopColor: c.line,
          }}
        >
          {replyTo && (
            <View style={{ padding: 10, gap: 5 }}>
              <Text style={text.label}>Reply to {replyTo.sender.name}</Text>
              <Text style={text.muted} numberOfLines={1}>
                {attachmentLabel(replyTo)}
              </Text>
              <IconButton
                icon="close"
                label="Cancel reply"
                onPress={() => setReplyTo(null)}
              />
            </View>
          )}
          {data.canSend && <AttachTray picker={picker} />}
          {data.canSend ? (
            <View
              style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}
            >
              <AttachButton picker={picker} disabled={sending} />
              <TextInput
                accessibilityLabel="Group message"
                placeholder={
                  picker.pending ? "Add a message…" : "Message the group…"
                }
                value={draft}
                onChangeText={setDraft}
                multiline
                maxLength={2000}
                style={{
                  flex: 1,
                  maxHeight: 120,
                  minHeight: 46,
                  backgroundColor: "#F2E9E1",
                  borderRadius: 20,
                  padding: 14,
                  color: c.charcoal,
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send group message"
                disabled={(!draft.trim() && !picker.pending) || sending}
                onPress={() => void send()}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor:
                    draft.trim() || picker.pending ? c.coralBright : "#DDCFC3",
                }}
              >
                {sending ? (
                  <ActivityIndicator color={c.white} />
                ) : (
                  <Ionicons name="send" size={20} color={c.white} />
                )}
              </Pressable>
            </View>
          ) : (
            <Text style={[text.muted, { textAlign: "center" }]}>
              {data.messagingMode === "organiser_only" && !data.isOrganiser
                ? "Only the organiser can send messages. You can read updates here."
                : "Sending messages is currently restricted."}
            </Text>
          )}
        </View>
      </KeyboardAvoidingView>
      <GroupMessageTools
        groupId={id}
        message={selectedMessage}
        organiser={data.isOrganiser}
        canSend={data.canSend}
        onReply={setReplyTo}
        onClose={() => setSelectedMessage(null)}
        onChanged={async (message) => {
          try {
            if (visibleOlder?.messages.some((m) => m.id === message.id)) {
              const page = await api<PlanGroupThread>(`/plan-groups/${id}?before=${message.sequence + 1}`);
              const updated = page.messages.find((m) => m.id === message.id);
              if (updated) setOlder((current) => current && current.visibilityKey === page.visibilityKey
                ? { ...current, messages: current.messages.map((m) => m.id === updated.id ? updated : m) }
                : current);
            }
            await query.refetch();
          } catch {
            setError("Your change was saved, but the message could not be refreshed. Please reopen the chat.");
          }
          void client.invalidateQueries({ queryKey: ["plan-groups"] });
        }}
      />
      <PhotoViewer path={viewing} onClose={() => setViewing(null)} />
    </SafeAreaView>
  );
}
