import React, { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { api } from "../services/api";
import type { GroupMessage } from "../services/planGroups";
import { Notice, text } from "../components/ui";
import { colors as c } from "../theme";

export function GroupMessageTools({ groupId, message, organiser, canSend, onReply, onClose, onChanged }: {
  groupId: string;
  message: GroupMessage | null;
  organiser: boolean;
  canSend: boolean;
  onReply: (message: GroupMessage) => void;
  onClose: () => void;
  onChanged: (message: GroupMessage) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  function close() {
    if (busy) return;
    setError("");
    setConfirmDelete(false);
    onClose();
  }
  async function action(body: unknown) {
    if (busy || !message) return;
    setBusy(true);
    setError("");
    try {
      await api(`/plan-groups/${groupId}/messages/${message.id}/action`, {
        method: "POST", body: JSON.stringify(body),
      });
      await onChanged(message);
      setConfirmDelete(false);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal visible={!!message} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.45)" }}>
        <View style={{ backgroundColor: c.white, borderRadius: 18, padding: 20, gap: 14 }}>
          <Text style={text.label}>{confirmDelete ? "Remove this message for everyone?" : "Message options"}</Text>
          {!confirmDelete && message && (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {["❤️", "👍", "😂", "🎉", "🔥"].map((emoji) => {
                  const mine = !!message.reactions?.some((r) => r.emoji === emoji && r.own);
                  return <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`${mine ? "Remove reaction" : "React"} ${emoji}`} accessibilityState={{ selected: mine }} disabled={busy} onPress={() => void action({ action: "react", emoji: mine ? null : emoji })} style={{ padding: 8, backgroundColor: mine ? c.soft : "transparent", borderRadius: 10 }}><Text style={{ fontSize: 24 }}>{emoji}</Text></Pressable>;
                })}
              </View>
              {canSend && <Pressable accessibilityRole="button" disabled={busy} onPress={() => { onReply(message); close(); }} style={{ paddingVertical: 8 }}><Text style={text.label}>Reply</Text></Pressable>}
              {organiser && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void action({ action: "pin", pinned: !message.pinned })} style={{ paddingVertical: 8 }}><Text style={text.label}>{message.pinned ? "Unpin" : "Pin announcement"}</Text></Pressable>}
              {(message.own || organiser) && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirmDelete(true)} style={{ paddingVertical: 8 }}><Text style={{ color: "#A83229" }}>Delete</Text></Pressable>}
            </>
          )}
          {confirmDelete && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void action({ action: "delete" })} style={{ paddingVertical: 8 }}><Text style={{ color: "#A83229" }}>{busy ? "Deleting…" : "Delete for everyone"}</Text></Pressable>}
          {!!error && <Notice>{error}</Notice>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={{ paddingVertical: 8 }}><Text style={text.muted}>Cancel</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}
