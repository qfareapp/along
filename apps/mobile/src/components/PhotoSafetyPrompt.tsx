import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { usePhotoSafetyPrompt } from "../services/imageModerationConsent";
import { colors as c } from "../theme";

/** Themed "Photo safety check" popup. Mounted once in the root layout. */
export function PhotoSafetyPrompt() {
  const open = usePhotoSafetyPrompt((s) => !!s.pending);
  const answer = usePhotoSafetyPrompt((s) => s.answer);
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={() => answer(false)}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          accessibilityLabel="Photo safety check"
          style={styles.card}
        >
          <LinearGradient
            colors={["#174F54", "#326B69"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.badge}
          >
            <Ionicons name="shield-checkmark" size={32} color={c.white} />
          </LinearGradient>
          <Text accessibilityRole="header" style={styles.title}>
            Photo safety check
          </Text>
          <Text style={styles.body}>
            Before your photo is published, it goes through a quick automated
            safety check. Photos that appear to contain nudity or sexual content
            can&apos;t be shared on Along.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => answer(true)}
            style={({ pressed }) => [
              styles.primary,
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={styles.primaryText}>Agree and continue</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => answer(false)}
            style={({ pressed }) => [
              styles.cancel,
              pressed && { opacity: 0.6 },
            ]}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(9,62,67,0.5)",
  },
  card: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    padding: 24,
    gap: 10,
    borderRadius: 26,
    backgroundColor: c.ivory,
  },
  badge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: { fontSize: 22, fontWeight: "800", color: c.charcoal },
  body: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    color: c.muted,
    marginBottom: 8,
  },
  primary: {
    alignSelf: "stretch",
    alignItems: "center",
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: c.coralBright,
  },
  primaryText: { fontSize: 16, fontWeight: "700", color: c.white },
  cancel: { alignSelf: "stretch", alignItems: "center", paddingVertical: 12 },
  cancelText: { fontSize: 15, fontWeight: "600", color: c.teal },
});
