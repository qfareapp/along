import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, ApiError, isSigningOut } from "./api";
import { addOutboxMessage, listOutboxMessages, removeOutboxMessage, setOutboxStatus, type OutboxMessage } from "./outboxStorage";
import type { ChatMessage, ConversationThread } from "./chat";
import type { GroupMessage, PlanGroupThread } from "./planGroups";
import { createOutboxRunner } from "./outboxRunner";

export function useOutbox(kind: "direct" | "group", target: string | undefined, owner: string | undefined) {
  const client = useQueryClient();
  const query = useQuery({ queryKey:["outbox",owner], enabled:Platform.OS !== "web" && !!owner, queryFn:()=>listOutboxMessages(owner!), refetchInterval:5000, retry:false });
  return {
    owner,
    error: query.error,
    items:(query.data ?? []).filter(item=>item.kind===kind && item.target===target),
    async enqueue(item: Omit<OutboxMessage,"owner"|"status"|"createdAt">) {
      if (!owner) throw new Error("Your account must be loaded before a message can be queued.");
      await addOutboxMessage({...item,owner,status:"queued",createdAt:Date.now()});
      await client.invalidateQueries({queryKey:["outbox",owner]});
      void processOutbox(owner,client).catch(() => {});
    },
    async retry(id:string) { if (!owner) return; await setOutboxStatus(owner,id,"queued"); await client.invalidateQueries({queryKey:["outbox",owner]}); void processOutbox(owner,client).catch(() => {}); },
    async discard(id:string) { if (!owner) return; await removeOutboxMessage(owner,id); await client.invalidateQueries({queryKey:["outbox",owner]}); },
  };
}
const runOutbox = createOutboxRunner<{owner:string; client:QueryClient}>(
  ({owner, client}) => !isSigningOut() && AppState.currentState === "active" && client.getQueryData<{user:{_id:string}}>(["current-account"])?.user._id === owner,
  async ({owner, client}) => {
  try {
    const entries=await listOutboxMessages(owner);
    for (const item of entries) {
      if (item.status !== "queued" || AppState.currentState !== "active" || isSigningOut() || client.getQueryData<{user:{_id:string}}>(["current-account"])?.user._id !== owner) continue;
      try {
        const root=item.kind === "direct" ? "conversations" : "plan-groups";
        const sent = await api<ChatMessage | GroupMessage>(`/${root}/${item.target}/messages`,{method:"POST",body:JSON.stringify({text:item.text,clientId:item.id,...(item.replyTo ? {replyTo:item.replyTo} : {})})});
        // A refresh started before the POST can contain an older snapshot. Stop
        // it before inserting the acknowledgement and removing the queued row.
        const threadKey = [item.kind === "direct" ? "conversation" : "plan-group", item.target];
        await client.cancelQueries({queryKey:threadKey, exact:true});
        if (!isSigningOut() && client.getQueryData<{user:{_id:string}}>(["current-account"])?.user._id === owner) {
          if (item.kind === "direct") {
            const message = sent as ChatMessage;
            client.setQueryData<ConversationThread>(threadKey, current =>
              current && !current.messages.some(existing => existing.id === message.id || (existing.clientId && existing.clientId === item.id))
                ? {...current, messages:[...current.messages, message]}
                : current,
            );
          } else {
            const message = sent as GroupMessage;
            client.setQueryData<PlanGroupThread>(threadKey, current =>
              current && !current.messages.some(existing => existing.id === message.id || (existing.clientId && existing.clientId === item.id))
                ? {...current, messages:[...current.messages, message], lastSequence:Math.max(current.lastSequence, message.sequence)}
                : current,
            );
          }
        }
        await removeOutboxMessage(owner,item.id);
        void client.invalidateQueries({queryKey:[item.kind === "direct" ? "conversation" : "plan-group",item.target]});
        void client.invalidateQueries({queryKey:[item.kind === "direct" ? "conversations" : "plan-groups"]});
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) await setOutboxStatus(owner,item.id,"failed");
        else return false;
      }
      void client.invalidateQueries({queryKey:["outbox",owner]});
    }
    return true;
  } finally { void client.invalidateQueries({queryKey:["outbox",owner]}); }
  },
);
export async function processOutbox(owner:string, client:QueryClient) {
  await runOutbox({owner, client});
}
export function useOutboxSync(owner:string | undefined, client:QueryClient) {
  useEffect(()=>{
    if (!owner || Platform.OS === "web") return;
    const run=()=>void processOutbox(owner,client).catch(()=>{});
    run(); const timer=setInterval(run,15000);
    const subscription=AppState.addEventListener("change",state=>{if(state==="active")run();});
    return ()=>{clearInterval(timer);subscription.remove();};
  },[owner,client]);
}
