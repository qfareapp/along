import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Button, Header, Notice, Screen, text } from "../components/ui";
import { api } from "../services/api";
import { useCurrentAccount } from "../services/account";
import { colors as c } from "../theme";

/** One-step selfie match, opened straight from the "Get verified" popup. */
export function VerifyIdentity() {
  const client = useQueryClient();
  const account = useCurrentAccount();
  const [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [matched, setMatched] = useState(false);
  const verified =
    matched ||
    !!account.data?.user.identityVerified ||
    !!account.data?.user.photoMatched;
  const hasPhoto = !!account.data?.profile?.photos?.length;
  async function matchPhoto() {
    if (!consent || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted)
        throw new Error("Allow camera access to take a selfie.");
      const captured = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        cameraType: ImagePicker.CameraType.front,
        quality: 0.7,
      });
      if (captured.canceled) return;
      const image = captured.assets[0];
      const body = new FormData();
      if (Platform.OS === "web")
        body.append(
          "photo",
          await (await fetch(image.uri)).blob(),
          "selfie.jpg",
        );
      else
        body.append("photo", {
          uri: image.uri,
          name: "selfie.jpg",
          type: image.mimeType ?? "image/jpeg",
        } as unknown as Blob);
      const result = await api<{ matched: boolean }>("/profile/photo-match", {
        method: "POST",
        body,
        headers: { "X-Photo-Match-Consent": "yes" },
      });
      setMatched(result.matched);
      setMessage(
        result.matched
          ? ""
          : "We couldn't match the photos. Try a clear, well-lit selfie with one face, and check your main photo shows you clearly.",
      );
      await client.invalidateQueries({ queryKey: ["current-account"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Photo matching failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen width="reading">
      <Header
        back
        title="Get verified"
        subtitle="Match a selfie to your profile photo"
      />
      <View style={{ alignItems: "center", gap: 12, marginVertical: 24 }}>
        <View
          style={{
            width: 84,
            height: 84,
            borderRadius: 42,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: verified ? c.teal : c.coralBright,
          }}
        >
          <Ionicons
            name={verified ? "checkmark" : "shield-checkmark"}
            size={40}
            color={c.white}
          />
        </View>
        <Text style={[text.label, { fontSize: 20 }]}>
          {verified ? "You're verified" : "Verify it's you"}
        </Text>
        <Text style={[text.muted, { textAlign: "center" }]}>
          {verified
            ? "You can now create and join plans, events and groups."
            : "Take one selfie and we'll compare it with your main profile photo. It takes about a minute."}
        </Text>
      </View>
      {verified ? (
        <Button onPress={() => router.back()}>Continue</Button>
      ) : (
        <View style={{ gap: 14 }}>
          <Notice>
            Your selfie is only compared with your main profile photo and is not
            stored by Along after processing. This does not verify identity or
            liveness.
          </Notice>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
            onPress={() => setConsent(!consent)}
          >
            <Text style={text.label}>
              {consent ? "☑" : "☐"} I agree to this photo comparison
            </Text>
          </Pressable>
          {!hasPhoto && !account.isPending && (
            <Text accessibilityRole="alert" style={{ color: "#BA4034" }}>
              Add a main profile photo first, then come back to verify.
            </Text>
          )}
          <Button
            icon="camera-outline"
            disabled={!consent || !hasPhoto}
            loading={busy}
            onPress={() => void matchPhoto()}
          >
            Take selfie
          </Button>
          {!!message && (
            <Text accessibilityRole="alert" style={text.muted}>
              {message}
            </Text>
          )}
          <Button variant="outline" onPress={() => router.back()}>
            Later
          </Button>
        </View>
      )}
    </Screen>
  );
}
