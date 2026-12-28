import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { io } from "socket.io-client";
import { api, ApiError, apiBaseUrl, demoMode, getAccessToken } from "./api";
import { useCompletion } from "./onboarding";
export type Community = {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  category: string;
  communityType?: "interest" | "campus";
  coverImage?: string;
  rules?: string;
  memberCount: number;
  upcomingEvents: number;
  joined: boolean;
  muted: boolean;
  moderator?: boolean;
  unread?: number;
  lastSequence?: number;
  visibilityKey?: string;
};
export type CommunityMessage = {
  id: string;
  clientId?: string;
  sequence: number;
  text: string;
  deleted: boolean;
  own: boolean;
  pinned: boolean;
  createdAt: string;
  sender: { id: string; name: string; photoId?: string | null };
  reply: { name: string; text: string } | null;
  reactions: { emoji: string; count: number; own: boolean }[];
};
export type CommunityPage<T> = { items: T[]; next: string | null };
export const communityWrite = <T = unknown>(
  path: string,
  body?: unknown,
  method = "POST",
) =>
  api<T>(`/communities${path}`, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
export function useCommunities(scope = "all", search = "", enabled = true, communityType: "interest" | "campus" = "interest") {
  const completion = useCompletion();
  return useInfiniteQuery({
    queryKey: ["communities", scope, search, communityType],
    initialPageParam: "",
    enabled: enabled && !demoMode && !!completion.data?.activated,
    queryFn: ({ pageParam }) =>
      api<CommunityPage<Community>>(
        `/communities?scope=${scope}&communityType=${communityType}&q=${encodeURIComponent(search)}${pageParam ? `&cursor=${pageParam}` : ""}`,
      ),
    getNextPageParam: (page) => page.next ?? undefined,
    staleTime: 15000,
    retry: false,
  });
}
export function useCommunity(id: string) {
  return useQuery({
    queryKey: ["community", id],
    enabled: !!id && !demoMode,
    queryFn: () => api<Community>(`/communities/${id}`),
    retry: false,
    refetchInterval: 30000,
  });
}
export function useCommunityLive(id: string, enabled: boolean) {
  const client = useQueryClient();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    if (!enabled || !focused || !id || !apiBaseUrl) return;
    const socket = io(
      `${apiBaseUrl.replace(/\/api\/v1\/?$/, "")}/communities`,
      {
        autoConnect: false,
        transports: ["websocket"],
        auth: async (callback) => callback({ token: await getAccessToken() }),
      },
    );
    let changeTimer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      if (changeTimer) return;
      const states = [client.getQueryState(["community", id]), client.getQueryState(["community-messages", id])];
      const delay = Math.max(500, ...states.map((state) => state?.error instanceof ApiError && state.error.status === 429 ? 60000 - (Date.now() - state.errorUpdatedAt) : 0));
      changeTimer = setTimeout(() => {
      changeTimer = undefined;
      void client.invalidateQueries({ queryKey: ["community", id] });
      void client.invalidateQueries({ queryKey: ["community-messages", id] });
      void client.invalidateQueries({ queryKey: ["community-members", id] });
      void client.invalidateQueries({ queryKey: ["community-plans", id] });
      void client.invalidateQueries({ queryKey: ["community-notices"] });
      }, delay);
    };
    socket.on("connect", () => {
      socket.emit("community:subscribe", { communityId: id });
      changed();
    });
    socket.on("community:changed", changed);
    const retry = setInterval(() => {
      if (!socket.connected && AppState.currentState === "active")
        socket.connect();
    }, 15000);
    socket.on("community:access-revoked", () => {
      client.removeQueries({ queryKey: ["community-messages", id] });
      client.setQueryData<Community>(["community", id], (current) => current ? { ...current, joined: false } : current);
      changed();
      socket.disconnect();
    });
    const connect = () => {
      if (AppState.currentState === "active") socket.connect();
    };
    connect();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        connect();
        changed();
      } else socket.disconnect();
    });
    return () => {
      clearInterval(retry);
      if (changeTimer) clearTimeout(changeTimer);
      sub.remove();
      socket.disconnect();
    };
  }, [client, enabled, focused, id]);
  return focused;
}
export function useEventGroupLive(id: string, enabled: boolean) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!id || !enabled || !apiBaseUrl || demoMode) return;
    const socket = io(
      `${apiBaseUrl.replace(/\/api\/v1\/?$/, "")}/communities`,
      {
        transports: ["websocket"],
        auth: async (callback) => callback({ token: await getAccessToken() }),
      },
    );
    let changeTimer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      if (changeTimer) return;
      const state = client.getQueryState(["plan-group", id]);
      const delay = state?.error instanceof ApiError && state.error.status === 429 ? Math.max(500, 60000 - (Date.now() - state.errorUpdatedAt)) : 500;
      changeTimer = setTimeout(() => {
      changeTimer = undefined;
      void client.invalidateQueries({ queryKey: ["plan-group", id] });
      void client.invalidateQueries({ queryKey: ["plan-groups"] });
      }, delay);
    };
    socket.on("connect", () => {
      setConnected(false);
      socket.emit("event:subscribe", { groupId: id }, (result: {ok?: boolean}) => {
        if (result?.ok) { setConnected(true); changed(); }
      });
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));
    let revoked = false;
    let disposed = false;
    socket.on("event:changed", changed);
    socket.on("event:recheck", () => {
      // REST can refresh an expired token and distinguishes temporary failures from revocation.
      void client.invalidateQueries({ queryKey: ["plan-group", id] }).finally(() => {
        if (!revoked && !disposed) { socket.disconnect(); socket.connect(); }
      });
    });
    const retry = setInterval(() => {
      if (!revoked && !socket.connected) socket.connect();
    }, 15000);
    socket.on("event:access-revoked", () => {
      revoked = true;
      setConnected(false);
      client.removeQueries({ queryKey: ["plan-group", id] });
      changed();
      socket.disconnect();
    });
    return () => {
      disposed = true;
      clearInterval(retry);
      if (changeTimer) clearTimeout(changeTimer);
      socket.disconnect();
    };
  }, [client, enabled, id]);
  return enabled && connected;
}
