import React, { memo, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { colors as c } from "../theme";

/** Little reminders of the things people do along the way. */
const DOODLES: ComponentProps<typeof Ionicons>["name"][] = [
  "cafe-outline",
  "heart-outline",
  "airplane-outline",
  "chatbubble-ellipses-outline",
  "location-outline",
  "film-outline",
  "bicycle-outline",
  "sparkles-outline",
  "musical-notes-outline",
  "calendar-outline",
  "restaurant-outline",
  "people-outline",
  "walk-outline",
];
const TINTS = [c.teal, c.coralBright, c.green];
const TILTS = [-18, 12, -6, 20, -12, 6, 16];
const CELL = 76;

/** Decorative chat backdrop. Children (the message list) sit on top of it. */
export function ChatBackground({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  return (
    <View style={s.root}>
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={s.layer}
      >
        <LinearGradient
          colors={[c.ivory, "#FDF0E6", "#F4F3EC"]}
          locations={[0, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />
        <Doodles
          columns={Math.ceil(Math.min(width, 1000) / CELL) + 1}
          rows={Math.ceil(height / CELL)}
        />
      </View>
      {children}
    </View>
  );
}

// Memoised so typing and incoming messages never redraw the pattern.
const Doodles = memo(function Doodles({
  columns,
  rows,
}: {
  columns: number;
  rows: number;
}) {
  return Array.from({ length: rows * columns }, (_, i) => {
    const row = Math.floor(i / columns);
    const column = i % columns;
    // A fixed formula rather than random values keeps the pattern steady.
    const n = row * 5 + column;
    return (
      <Ionicons
        key={i}
        name={DOODLES[n % DOODLES.length]}
        size={n % 3 === 0 ? 26 : 21}
        color={TINTS[(row + column * 2) % TINTS.length]}
        style={[
          s.doodle,
          {
            top: row * CELL + (column % 2) * 14 + 10,
            left: column * CELL - (row % 2) * (CELL / 2) + 12,
            transform: [{ rotate: `${TILTS[n % TILTS.length]}deg` }],
          },
        ]}
      />
    );
  });
});

const s = StyleSheet.create({
  root: { flex: 1 },
  layer: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    pointerEvents: "none",
  },
  doodle: { position: "absolute", opacity: 0.09 },
});
