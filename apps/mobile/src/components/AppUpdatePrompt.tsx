import React, { useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { apiBaseUrl, demoMode } from "../services/api";
import { colors as c } from "../theme";

const CHECK_INTERVAL = 6 * 60 * 60 * 1000;
const REMIND_AFTER = 24 * 60 * 60 * 1000;
const stores = {
  android: "https://play.google.com/store/apps/details?id=com.qfareapp.along",
  ios: "https://apps.apple.com/app/id6842304281",
};

export function isNewerVersion(latest: string, installed: string): boolean {
  if (!/^\d+(?:\.\d+){1,3}$/.test(latest) || !/^\d+(?:\.\d+){1,3}$/.test(installed)) return false;
  const a = latest.split(".").map(Number);
  const b = installed.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

export function AppUpdatePrompt() {
  const [version, setVersion] = useState<string | null>(null);
  const [error, setError] = useState("");
  const lastCheck = useRef(0);
  const checking = useRef(false);
  const platform = Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : null;

  useEffect(() => {
    let active = true;
    async function check() {
      const installed = Constants.expoConfig?.version;
      if (!platform || !installed || !apiBaseUrl || demoMode || Constants.appOwnership === "expo" || checking.current || Date.now() - lastCheck.current < CHECK_INTERVAL) return;
      checking.current = true;
      lastCheck.current = Date.now();
      try {
        const response = await fetch(`${apiBaseUrl}/app-release`, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) return;
        const releases: unknown = await response.json();
        if (!releases || typeof releases !== "object") return;
        const latest = (releases as Record<string, unknown>)[platform];
        if (typeof latest !== "string" || !isNewerVersion(latest, installed)) return;
        const previous = await AsyncStorage.getItem(`along.update.later.${platform}.${latest}`);
        const dismissedAt = previous ? Number(previous) : 0;
        if (dismissedAt > 0 && Date.now() - dismissedAt < REMIND_AFTER) return;
        if (active) setVersion(latest);
      } catch {
        // Update checks must never interrupt normal app use.
      } finally {
        checking.current = false;
      }
    }
    void check();
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void check(); });
    return () => { active = false; subscription.remove(); };
  }, [platform]);

  function later() {
    if (platform && version) {
      lastCheck.current = Date.now();
      void AsyncStorage.setItem(`along.update.later.${platform}.${version}`, String(Date.now())).catch(() => {});
    }
    setVersion(null);
  }
  async function update() {
    if (!platform) return;
    try {
      await Linking.openURL(stores[platform]);
      later();
    } catch {
      setError("Could not open the store. Please try again.");
    }
  }
  return (
    <Modal visible={!!version} transparent animationType="fade" onRequestClose={later} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.card}>
          <Ionicons name="cloud-download-outline" size={36} color={c.teal} />
          <Text accessibilityRole="header" style={styles.title}>An update is available</Text>
          <Text style={styles.body}>A new version of Along is ready. Update to get the latest improvements.</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Pressable accessibilityRole="button" onPress={() => void update()} style={styles.primary}><Text style={styles.primaryText}>Update now</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={later} style={styles.later}><Text style={styles.laterText}>Later</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "rgba(20,25,28,0.55)" },
  card: { width: "100%", maxWidth: 360, alignItems: "center", padding: 24, gap: 12, borderRadius: 26, backgroundColor: c.white },
  title: { fontSize: 22, fontWeight: "800", color: c.charcoal },
  body: { fontSize: 14, lineHeight: 21, textAlign: "center", color: c.muted },
  error: { color: "#A83229", textAlign: "center" },
  primary: { alignSelf: "stretch", alignItems: "center", paddingVertical: 14, borderRadius: 16, backgroundColor: c.teal },
  primaryText: { fontSize: 16, fontWeight: "700", color: c.white },
  later: { alignSelf: "stretch", alignItems: "center", paddingVertical: 12 },
  laterText: { fontSize: 15, fontWeight: "600", color: c.teal },
});
