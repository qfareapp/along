import { useQuery } from "@tanstack/react-query";
import { api, ApiError, demoMode } from "./api";
import { useCompletion } from "./onboarding";
import { useEventGroupLive } from "./communities";
import type { ChatAttachment } from "./chat";
export type GroupMode = "everyone" | "organiser_only";
export type GroupMessage = {
  clientId?: string | null;
  attachment?: ChatAttachment | null;
  pinned?: boolean;
  deleted?: boolean;
  readByCount?: number;
  reply?: { name: string; text: string } | null;
  reactions?: { emoji: string; count: number; own: boolean }[];
  id: string;
  sequence: number;
  text: string;
  createdAt: string;
  own: boolean;
  kind: "message" | "created" | "joined" | "permissions" | "removed";
  sender: { id: string; name: string; isOrganiser: boolean };
};
export type PlanGroupSummary = {
  muted?: boolean;
  id: string;
  activityId: string;
  title: string;
  messagingMode: GroupMode;
  isOrganiser: boolean;
  canSend: boolean;
  memberCount: number;
  unread: number;
  lastSequence: number;
  lastReadSequence: number;
  updatedAt: string;
  lastMessage: GroupMessage | null;
  visibilityKey?: string;
};
export type PlanGroupThread = PlanGroupSummary & {
  members: { id: string; name: string; isOrganiser: boolean; own?: boolean }[];
  messages: GroupMessage[];
  nextBefore: number | null;
};
export function usePlanGroups(poll = false) {
  const completion = useCompletion();
  return useQuery({
    queryKey: ["plan-groups"],
    enabled: !demoMode && !!completion.data?.activated,
    queryFn: () => api<PlanGroupSummary[]>("/plan-groups"),
    retry: false,
    refetchInterval: poll ? 10000 : false,
  });
}
export function usePlanGroupThread(id: string, active: boolean) {
  const connected = useEventGroupLive(id, active);
  return useQuery({
    queryKey: ["plan-group", id],
    enabled: !demoMode && !!id && active,
    queryFn: () => api<PlanGroupThread>(`/plan-groups/${id}`),
    retry: false,
    refetchInterval: (query) => {
      const error = query.state.error;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
      return error instanceof ApiError && error.status === 429 ? 60000 : connected ? 30000 : 10000;
    },
  });
}
