import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useVerifyPrompt } from "../store/useVerifyPrompt";
import { colors as c } from "../theme";

/** "Get verified to join" popup. Mounted once in the root layout. */
export function VerifyPrompt() {
  const open = useVerifyPrompt((s) => s.open);
  const hide = useVerifyPrompt((s) => s.hide);
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={hide}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          accessibilityLabel="Get verified to join"
          style={styles.card}
        >
          <View style={styles.badge}>
            <Ionicons name="shield-checkmark" size={30} color={c.white} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            Get verified to join
          </Text>
          <Text style={styles.body}>
            Match a quick selfie to your profile photo to join plans, events and
            groups. It keeps everyone on Along real and safe, and takes about a
            minute.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              hide();
              router.push("/verify");
            }}
            style={({ pressed }) => [
              styles.primary,
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={styles.primaryText}>Verify now</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={hide}
            style={({ pressed }) => [styles.later, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.laterText}>Later</Text>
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
    backgroundColor: "rgba(20,25,28,0.55)",
  },
  card: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    padding: 24,
    gap: 10,
    borderRadius: 26,
    backgroundColor: c.white,
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    backgroundColor: c.coralBright,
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
  later: { alignSelf: "stretch", alignItems: "center", paddingVertical: 12 },
  laterText: { fontSize: 15, fontWeight: "600", color: c.teal },
});
