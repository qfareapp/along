import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { requestLocationPermission } from "../services/locationPermission";
import { Field, text } from "./ui";
import { colors as c } from "../theme";

export type DistanceChoice = {
  range: string;
  unit: "km" | "mi";
  location?: { latitude: number; longitude: number };
};
export function distanceRange(km: number, unit: DistanceChoice["unit"]) {
  const range = km / (unit === "mi" ? 1.609344 : 1);
  return String(
    Math.abs(range - Math.round(range)) < 0.001
      ? Math.round(range)
      : Number(range.toFixed(4)),
  );
}
export const distanceKm = (value: DistanceChoice) =>
  value.range.trim() === ""
    ? null
    : Math.round(
        Number(value.range) * (value.unit === "mi" ? 1.609344 : 1) * 1000,
      ) / 1000;
export function validDistance(value: DistanceChoice) {
  const km = distanceKm(value);
  return (
    km === null ||
    (Number.isFinite(km) && km >= 1 && km <= 500 && !!value.location)
  );
}

export function DistancePreference({
  value,
  onChange,
  context = "profile",
  distanceSource = "user",
  onDistanceSourceChange,
  venueLabel = "The venue",
}: {
  value: DistanceChoice;
  onChange: (value: DistanceChoice) => void;
  context?: "profile" | "plan";
  distanceSource?: "user" | "venue";
  onDistanceSourceChange?: (source: "user" | "venue") => void;
  venueLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latestValue = useRef(value);
  useEffect(() => {
    latestValue.current = value;
  }, [value]);
  async function locate() {
    setBusy(true);
    setError("");
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await requestLocationPermission();
      if (!permission.granted)
        throw new Error(
          "Allow location access in your device settings, then try again.",
        );
      const position = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () =>
              reject(
                new Error(
                  "Couldn't find your location. Check that location services are on and try again.",
                ),
              ),
            20000,
          );
        }),
      ]);
      onChange({
        ...latestValue.current,
        location: {
          latitude: Math.round(position.coords.latitude * 1000) / 1000,
          longitude: Math.round(position.coords.longitude * 1000) / 1000,
        },
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Couldn't get your location. Try again.",
      );
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }
  const maximum = value.unit === "km" ? "500" : "310.68";
  const [custom, setCustom] = useState(false);
  const presets = [5, 10, 25, 50, 100, 250];
  const isPreset = presets.some((range) => Number(value.range) === range);
  const any = value.range === "";
  const plan = context === "plan";
  const usesVenue = plan && distanceSource === "venue";
  const invalid =
    distanceKm(value) !== null &&
    !validDistance({ ...value, location: { latitude: 0, longitude: 0 } });
  const chip = (selected: boolean, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        distanceStyles.chip,
        selected && distanceStyles.chipOn,
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: "700",
          color: selected ? c.white : c.teal,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 14 }}>
      <View style={distanceStyles.readout}>
        <View style={distanceStyles.readoutIcon}>
          <Ionicons
            name={any ? "earth-outline" : "navigate-circle-outline"}
            size={22}
            color={c.white}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: "#CFE3E1" }}>
            {plan ? "Who can find this plan" : "How far to look"}
          </Text>
          <Text style={{ fontSize: 18, fontWeight: "800", color: c.white }}>
            {any ? "Anyone, anywhere" : `Within ${value.range} ${value.unit}`}
          </Text>
        </View>
        <View style={distanceStyles.unit}>
          {(["km", "mi"] as const).map((unit) => (
            <Pressable
              key={unit}
              accessibilityRole="button"
              accessibilityLabel={unit === "km" ? "Kilometres" : "Miles"}
              accessibilityState={{ selected: value.unit === unit }}
              onPress={() => {
                const km = distanceKm(value);
                onChange({
                  ...value,
                  unit,
                  range: km === null ? "" : distanceRange(km, unit),
                });
              }}
              style={[
                distanceStyles.unitOption,
                value.unit === unit && { backgroundColor: c.white },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "800",
                  color: value.unit === unit ? c.teal : "#CFE3E1",
                }}
              >
                {unit}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {plan && onDistanceSourceChange && (
        <View style={{ gap: 8 }}>
          <Text style={text.label}>Measure distance from</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {(
              [
                ["user", "My location", "person-circle-outline"],
                ["venue", venueLabel, "location-outline"],
              ] as const
            ).map(([source, label, icon]) => {
              const on = distanceSource === source;
              return (
                <Pressable
                  key={source}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => onDistanceSourceChange(source)}
                  style={[distanceStyles.source, on && distanceStyles.sourceOn]}
                >
                  <Ionicons name={icon} size={20} color={on ? c.white : c.teal} />
                  <Text
                    style={{
                      fontWeight: "700",
                      color: on ? c.white : c.charcoal,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={{ gap: 8 }}>
        <Text style={text.label}>Maximum distance</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {chip(any, "Any", () => {
            setCustom(false);
            onChange({ ...value, range: "" });
          })}
          {presets.map((range) =>
            chip(Number(value.range) === range, `${range} ${value.unit}`, () => {
              setCustom(false);
              onChange({ ...value, range: String(range) });
            }),
          )}
          {chip(custom || (!any && !isPreset), "Custom", () => setCustom(true))}
        </View>
        {(custom || (!any && !isPreset)) && (
          <Field
            label={`Exact distance (${value.unit})`}
            value={value.range}
            onChangeText={(range) => onChange({ ...value, range })}
            placeholder={`1 to ${maximum} ${value.unit}`}
            keyboardType="decimal-pad"
            maxLength={10}
          />
        )}
      </View>
      {invalid && (
        <Text accessibilityRole="alert" style={{ color: "#A83229" }}>
          Choose a distance from{" "}
          {value.unit === "km" ? "1–500 km" : "0.622–310.68 mi"}.
        </Text>
      )}
      {(!plan || distanceSource === "user") && (!any || !plan) && (
        <View style={distanceStyles.location}>
          <Ionicons
            name={value.location ? "checkmark-circle" : "alert-circle-outline"}
            size={22}
            color={value.location ? c.green : c.coralBright}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700", color: c.charcoal }}>
              {value.location ? "Location ready" : "Location needed"}
            </Text>
            <Text style={{ fontSize: 12, color: c.muted }}>
              {value.location
                ? "Only an approximate spot is used."
                : "Set it to use a distance limit."}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void locate()}
            style={distanceStyles.locate}
          >
            {busy ? (
              <ActivityIndicator color={c.teal} />
            ) : (
              <Text style={{ color: c.teal, fontWeight: "700", fontSize: 13 }}>
                {value.location ? "Update" : "Use my location"}
              </Text>
            )}
          </Pressable>
        </View>
      )}
      <Text style={text.muted}>
        {usesVenue
          ? `People must be within this distance of ${venueLabel.toLowerCase()} to find and request this plan. Their saved approximate location is used for the check.`
          : plan
            ? "Only people within this radius can find and request your plan. Your coordinates are never shown, and your profile location isn't changed."
            : `${value.location ? "Location ready. Save your preferences to apply changes. " : "Set your location to use a distance range. "}Your radius includes nearby cities. Only an approximate location is saved; it is never shown on your profile.`}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: "#A83229" }}>
          {error}
        </Text>
      )}
    </View>
  );
}
const distanceStyles = StyleSheet.create({
  readout: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: c.teal,
  },
  readoutIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  unit: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  unitOption: {
    minWidth: 38,
    paddingVertical: 6,
    borderRadius: 9,
    alignItems: "center",
  },
  source: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  sourceOn: { backgroundColor: c.teal, borderColor: c.teal },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  chipOn: { backgroundColor: c.coralBright, borderColor: c.coralBright },
  location: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
  },
  locate: {
    minWidth: 78,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.teal,
  },
});
