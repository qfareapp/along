/** Photo, camera and file sharing used by direct chats and plan group chats. */
import React, { useState } from "react";
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  formatFileSize,
  type ChatAttachment,
  type OutgoingAttachment,
} from "../services/chat";
import { colors as c } from "../theme";
import { MemberPhoto } from "./DiscoveryCard";
import { IconButton, text } from "./ui";

/** Holds the attach menu and the photo or file waiting to be sent. */
export function useAttachmentPicker(onError: (message: string) => void) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, setPending] = useState<OutgoingAttachment | null>(null);

  async function pickPhoto(camera: boolean) {
    setMenuOpen(false);
    onError("");
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted)
          throw new Error("Allow camera access in Settings to take a photo.");
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.85,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const photo = result.assets[0];
      if (photo.fileSize && photo.fileSize > 30 * 1024 * 1024)
        throw new Error(
          "Choose a source photo up to 30 MB. It will be compressed automatically.",
        );
      setPending({
        kind: "image",
        uri: photo.uri,
        name: photo.fileName ?? "photo.jpg",
        mimeType: photo.mimeType ?? "image/jpeg",
        size: photo.fileSize,
        file: photo.file,
      });
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't open your photos.");
    }
  }

  async function pickFile() {
    setMenuOpen(false);
    onError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "text/plain",
          "text/csv",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const doc = result.assets[0];
      if (doc.size && doc.size > 20 * 1024 * 1024)
        throw new Error("Choose a file up to 20 MB.");
      setPending({
        kind: "file",
        uri: doc.uri,
        name: doc.name,
        mimeType: doc.mimeType ?? "application/octet-stream",
        size: doc.size,
        file: doc.file,
      });
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't open your files.");
    }
  }

  return { menuOpen, setMenuOpen, pending, setPending, pickPhoto, pickFile };
}
export type AttachmentPicker = ReturnType<typeof useAttachmentPicker>;

export function AttachButton({
  picker,
  disabled,
}: {
  picker: AttachmentPicker;
  disabled?: boolean;
}) {
  const open = picker.menuOpen;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        open ? "Close attachment options" : "Attach a photo or file"
      }
      accessibilityState={{ expanded: open }}
      disabled={disabled}
      onPress={() => picker.setMenuOpen(!open)}
      style={({ pressed }) => [
        s.attach,
        open && { backgroundColor: c.teal },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Ionicons
        name={open ? "close" : "add"}
        size={22}
        color={open ? c.white : c.teal}
      />
    </Pressable>
  );
}

/** Shows the source choices, or a preview of what is about to be sent. */
export function AttachTray({ picker }: { picker: AttachmentPicker }) {
  const { pending } = picker;
  if (!picker.menuOpen && !pending) return null;
  return (
    <View style={s.tray}>
      {pending ? (
        <View style={s.pending}>
          {pending.kind === "image" ? (
            <Image source={{ uri: pending.uri }} style={s.pendingThumb} />
          ) : (
            <View style={[s.fileIcon, { width: 46, height: 46 }]}>
              <Ionicons name="document-text" size={22} color={c.coralBright} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={text.label}>
              {pending.kind === "image" ? "Photo" : pending.name}
            </Text>
            <Text style={[text.muted, { fontSize: 12 }]}>
              {pending.size ? `${formatFileSize(pending.size)} · ` : ""}
              Add a message or tap send
            </Text>
          </View>
          <IconButton
            icon="close-circle"
            label="Remove attachment"
            color={c.muted}
            onPress={() => picker.setPending(null)}
          />
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {(
            [
              {
                label: "Photos",
                icon: "images",
                color: c.coralBright,
                onPress: () => void picker.pickPhoto(false),
              },
              ...(Platform.OS === "web"
                ? []
                : [
                    {
                      label: "Camera",
                      icon: "camera",
                      color: c.teal,
                      onPress: () => void picker.pickPhoto(true),
                    } as const,
                  ]),
              {
                label: "File",
                icon: "document-text",
                color: c.green,
                onPress: () => void picker.pickFile(),
              },
            ] as const
          ).map((option) => (
            <Pressable
              key={option.label}
              accessibilityRole="button"
              accessibilityLabel={`Attach from ${option.label}`}
              onPress={option.onPress}
              style={({ pressed }) => [
                s.attachOption,
                pressed && { opacity: 0.7 },
              ]}
            >
              <View
                style={[
                  s.attachIcon,
                  { backgroundColor: option.color + "1A" },
                ]}
              >
                <Ionicons name={option.icon} size={20} color={option.color} />
              </View>
              <Text style={s.attachLabel}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** A received or sent photo or file, drawn inside a message bubble. */
export function MessageAttachment({
  attachment,
  own,
  onOpenPhoto,
  onOpenFile,
  onLongPress,
}: {
  attachment: ChatAttachment;
  own: boolean;
  onOpenPhoto: (path: string) => void;
  onOpenFile: () => void;
  onLongPress?: () => void;
}) {
  if (attachment.kind === "image")
    return (
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel="Open photo"
        onPress={() => onOpenPhoto(attachment.path)}
        onLongPress={onLongPress}
      >
        <MemberPhoto path={attachment.path} style={s.photo} />
      </Pressable>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${attachment.name}`}
      onPress={onOpenFile}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        s.fileCard,
        own && { backgroundColor: "rgba(255,255,255,0.18)" },
        // White received bubbles need a tinted card to set the file apart.
        !own && { backgroundColor: c.soft },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={[s.fileIcon, own && { backgroundColor: c.white }]}>
        <Ionicons name="document-text" size={20} color={c.coralBright} />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          numberOfLines={1}
          style={[s.fileName, { color: own ? c.white : c.charcoal }]}
        >
          {attachment.name}
        </Text>
        <Text
          style={{
            fontSize: 11,
            color: own ? "rgba(255,255,255,0.8)" : c.muted,
          }}
        >
          {formatFileSize(attachment.size)} · Tap to open
        </Text>
      </View>
      <Ionicons
        name="download-outline"
        size={18}
        color={own ? c.white : c.teal}
      />
    </Pressable>
  );
}

/** Opens a short-lived download link in the browser or system viewer. */
export async function openDownload(url: string) {
  if (Platform.OS === "web") window.open(url, "_blank", "noopener");
  else await Linking.openURL(url);
}

export function PhotoViewer({
  path,
  onClose,
}: {
  path: string | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={!!path}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={s.viewer}>
        {!!path && (
          <MemberPhoto
            path={path}
            resizeMode="contain"
            style={{
              width: "100%",
              height: "80%",
              backgroundColor: "transparent",
            }}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          onPress={onClose}
          style={[s.viewerClose, { top: insets.top + 12 }]}
        >
          <Ionicons name="close" size={24} color={c.white} />
        </Pressable>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  photo: { width: 230, height: 230, borderRadius: 16 },
  fileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 220,
    padding: 10,
    borderRadius: 14,
  },
  fileIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#FFE1D5",
    alignItems: "center",
    justifyContent: "center",
  },
  fileName: { fontSize: 13, fontWeight: "700" },
  tray: {
    marginHorizontal: 12,
    marginBottom: 2,
    padding: 10,
    borderRadius: 18,
    backgroundColor: "#FFFCF8",
    borderWidth: 1,
    borderColor: c.line,
  },
  pending: { flexDirection: "row", alignItems: "center", gap: 12 },
  pendingThumb: { width: 46, height: 46, borderRadius: 12 },
  attachOption: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 6 },
  attachIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  attachLabel: { fontSize: 12, fontWeight: "600", color: c.charcoal },
  attach: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  viewer: {
    flex: 1,
    backgroundColor: "rgba(9,20,23,0.94)",
    alignItems: "center",
    justifyContent: "center",
  },
  viewerClose: {
    position: "absolute",
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
});
