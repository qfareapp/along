import { compressPhoto } from "./compressPhoto";
import { useQuery, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { io } from "socket.io-client";
import { AppState, Platform } from "react-native";
import { api, apiBaseUrl, demoMode, getAccessToken } from "./api";
import { useCompletion } from "./onboarding";
import { usePlanGroups, type GroupMessage } from "./planGroups";

export type ChatMember = {
  id: string;
  name: string;
  identityVerified: boolean;
  photoId: string | null;
};
export type ChatAttachment = {
  kind: "image" | "file";
  name: string;
  mimeType: string;
  size: number;
  path: string;
};
export type ChatMessage = {
  clientId?: string | null;
  deleted?: boolean;
  replyToId?: string | null;
  gameInvitationId?: string | null;
  gameSessionId?: string | null;
  gameEvent?: string | null;
  socialMomentId?: string | null;
  attachment?: ChatAttachment | null;
  id: string;
  text: string;
  own: boolean;
  createdAt: string;
  deliveredAt?: string | null;
  readAt: string | null;
};
export type ConversationSummary = {
  activityConnection?: boolean;
  id: string;
  matchedAt: string;
  member: ChatMember;
  lastMessage: ChatMessage | null;
  unread: number;
};
export type ConversationThread = {
  nextBefore?: string | null;
  airportConnection?: boolean;
  airportPaused?: boolean;
  activityConnection?: boolean;
  id: string;
  matchedAt: string;
  canSend: boolean;
  waitingForOwner?: boolean;
  member: ChatMember;
  messages: ChatMessage[];
};
export function useConversations() {
  const completion = useCompletion();
  const query = useInfiniteQuery({
    queryKey: ["conversations"],
    enabled: !demoMode && !!completion.data?.activated,
    initialPageParam: "",
    queryFn: async ({ pageParam }) => {
      const page = await api<{
        items: ConversationSummary[];
        nextCursor: string | null;
        totalUnread: number;
      }>(
        `/conversations/inbox${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`,
      );
      // Download unread messages to the recipient app, then acknowledge only
      // the messages it received. Errors are retried on a later inbox sync.
      void Promise.allSettled(page.items.filter((row) => row.unread > 0).map(async (row) => {
        const messages = await api<ChatMessage[]>(`/conversations/${row.id}/pending-delivery`);
        if (messages.length) await api(`/conversations/${row.id}/delivered`, {
          method: "POST", body: JSON.stringify({ messageIds: messages.map((message) => message.id) }),
        });
      }));
      return page;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
    refetchInterval: 10000,
  });
  return {
    ...query,
    data: query.data
      ? [
          ...new Map(
            query.data.pages
              .flatMap((page) => page.items)
              .map((row) => [row.id, row]),
          ).values(),
        ]
      : undefined,
    totalUnread: query.data?.pages[0]?.totalUnread ?? 0,
  };
}
export function useUnreadCount() {
  const { totalUnread } = useConversations();
  const groups = usePlanGroups(true);
  return (
    totalUnread +
    (groups.data?.reduce((sum, group) => sum + group.unread, 0) ?? 0)
  );
}
export function useThread(id?: string) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [focused, setFocused] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => { const subscription = AppState.addEventListener("change", setAppState); return () => subscription.remove(); }, []);
  const active = focused && appState === "active";
  useEffect(() => {
    if (!active || !id || !apiBaseUrl || demoMode) return;
    const socket = io(`${apiBaseUrl.replace(/\/api\/v1\/?$/, "")}/communities`, {
      autoConnect: false,
      transports: ["websocket"],
      auth: async (callback) => callback({ token: await getAccessToken() }),
    });
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ["conversation", id] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
    };
    socket.on("connect", () => {
      setConnected(false);
      socket.emit("chat:subscribe", { conversationId: id }, (result: {ok?:boolean}) => {
        if (result?.ok) { setConnected(true); refresh(); }
      });
    });
    socket.on("chat:changed", refresh);
    socket.on("chat:access-revoked", () => {
      setConnected(false);
      client.removeQueries({ queryKey: ["conversation", id] });
      socket.disconnect();
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));
    socket.connect();
    return () => { socket.disconnect(); };
  }, [active, client, id]);
  return useQuery({
    queryKey: ["conversation", id],
    enabled: !demoMode && !!id && active,
    queryFn: () => api<ConversationThread>(`/conversations/${id}`),
    retry: false,
    refetchInterval: connected ? 30000 : 4000,
  });
}
export const sendChatMessage = (id: string, text: string, clientId?: string, replyTo?: string) =>
  api<ChatMessage>(`/conversations/${id}/messages`, {
    method: "POST",
    body: JSON.stringify({ text, clientId, replyTo }),
  });
/** Called on a new user submission; retain the result for every retry. */
export const newChatSubmissionId = () =>
  `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
export type OutgoingAttachment = {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  kind: "image" | "file";
  file?: Blob;
};
const preparedPhotos = new WeakMap<
  OutgoingAttachment,
  Promise<OutgoingAttachment>
>();
async function uploadAttachment<T>(
  path: string,
  attachment: OutgoingAttachment,
  text: string,
  clientId?: string,
  replyTo?: string,
) {
  if (attachment.kind === "image" || attachment.mimeType.startsWith("image/")) {
    const source = attachment;
    let prepared = preparedPhotos.get(source);
    if (!prepared) {
      prepared = compressPhoto(source.uri)
        .then((photo) => ({
          ...source,
          ...photo,
          kind: "image" as const,
          name: source.name.replace(/\.[^.]+$/, "") + ".jpg",
          file: undefined,
        }))
        .catch((error) => {
          preparedPhotos.delete(source);
          throw error;
        });
      preparedPhotos.set(source, prepared);
    }
    attachment = await prepared;
  }
  const form = new FormData();
  if (clientId) form.append("clientId", clientId);
  if (replyTo) form.append("replyTo", replyTo);
  if (text.trim()) form.append("text", text.trim());
  if (Platform.OS === "web")
    form.append(
      "file",
      attachment.file ?? (await (await fetch(attachment.uri)).blob()),
      attachment.name,
    );
  else
    form.append("file", {
      uri: attachment.uri,
      name: attachment.name,
      type: attachment.mimeType,
    } as unknown as Blob);
  return api<T>(path, { method: "POST", body: form });
}
export const sendChatAttachment = (
  id: string,
  attachment: OutgoingAttachment,
  text: string,
  clientId?: string,
  replyTo?: string,
) =>
  uploadAttachment<ChatMessage>(
    `/conversations/${id}/attachments`,
    attachment,
    text,
    clientId,
    replyTo,
  );
export const sendGroupAttachment = (
  groupId: string,
  attachment: OutgoingAttachment,
  text: string,
  clientId: string,
  replyTo?: string,
) =>
  uploadAttachment<GroupMessage>(
    `/plan-groups/${groupId}/attachments`,
    attachment,
    text,
    clientId,
    replyTo,
  );
/** A short-lived download URL, so files open without sharing the session token. */
async function downloadUrl(linkPath: string) {
  const { path } = await api<{ path: string }>(linkPath, { method: "POST" });
  return `${apiBaseUrl}${path}`;
}
export const attachmentUrl = (conversationId: string, messageId: string) =>
  downloadUrl(
    `/conversations/${conversationId}/messages/${messageId}/attachment-link`,
  );
export const groupAttachmentUrl = (groupId: string, messageId: string) =>
  downloadUrl(
    `/plan-groups/${groupId}/messages/${messageId}/attachment-link`,
  );
export const attachmentLabel = (
  message: Pick<ChatMessage, "text" | "attachment">,
) =>
  message.text ||
  (message.attachment?.kind === "image"
    ? "📷 Photo"
    : message.attachment
      ? `📎 ${message.attachment.name}`
      : "");
export const formatFileSize = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1048576
      ? `${Math.round(bytes / 1024)} KB`
      : `${(bytes / 1048576).toFixed(1)} MB`;
export const unmatch = (id: string) =>
  api(`/conversations/${id}/unmatch`, { method: "POST" });
export const formatChatTime = (value: string) => {
  const date = new Date(value);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
