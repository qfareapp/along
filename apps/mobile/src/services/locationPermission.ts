import * as Location from "expo-location";
import { Alert, Linking, Platform } from "react-native";

const title = "Location access is off";
const message =
  "Without location access, nearby discovery may be limited and some people may not be able to find you or your plans. You can allow location access in your device settings.";

/** Show the notice only after an explicit request, never during background checks. */
export async function requestLocationPermission() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message, [
        { text: "Not now", style: "cancel" },
        { text: "Open settings", onPress: () => { void Linking.openSettings().catch(() => {}); } },
      ]);
    }
  }
  return permission;
}
