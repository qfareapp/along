import React, { type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { colors as c } from "../theme";

type IconName = keyof typeof Ionicons.glyphMap;

/** Shared look of the restaurant module: cream panels, teal actions, coral accents. */
export const x = {
  panel: "#FFF6F2",
  line: "#F0E2DA",
  action: "#0B5F63",
  rust: "#C4533D",
  rustSoft: "#FBE4DB",
  mint: "#DDF0EE",
  sand: "#EFE9E7",
};

export const time = (v: string) =>
  new Date(v).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const fmtFull = (v: string) =>
  `${new Date(v).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} · ${time(v)}`;
export const fmtRange = (a: string, b: string) =>
  new Date(a).toDateString() === new Date(b).toDateString()
    ? `${fmtFull(a)} – ${time(b)}`
    : `${fmtFull(a)} – ${fmtFull(b)}`;

export function Hero({
  eyebrow,
  title,
  body,
  children,
}: {
  eyebrow: string;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <LinearGradient
      colors={["#1A6065", c.tealDark]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={u.hero}
    >
      <View style={[u.blob, { top: -40, right: -30 }]} />
      <View
        style={[
          u.blob,
          {
            bottom: -55,
            right: 60,
            width: 110,
            height: 110,
            backgroundColor: "rgba(244,119,104,0.35)",
          },
        ]}
      />
      <Text style={u.eyebrow}>{eyebrow}</Text>
      <Text style={u.heroTitle}>{title}</Text>
      <Text style={u.heroBody}>{body}</Text>
      {children}
    </LinearGradient>
  );
}

export function Section({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <View style={u.row}>
          <View style={u.sectionIcon}>
            <Ionicons name={icon} size={17} color={c.teal} />
          </View>
          <Text style={u.sectionTitle}>{title}</Text>
        </View>
        {!!subtitle && <Text style={u.sectionSub}>{subtitle}</Text>}
      </View>
      {children}
    </View>
  );
}

export function Panel({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[u.panel, style]}>{children}</View>;
}

export function Pill({
  label,
  tone,
  icon,
}: {
  label: string;
  tone: "warm" | "good" | "mint";
  icon?: IconName;
}) {
  const bg =
    tone === "good" ? "#E3F1EE" : tone === "mint" ? x.mint : x.rustSoft;
  const fg = tone === "warm" ? x.rust : c.green;
  return (
    <View style={[u.pill, { backgroundColor: bg }]}>
      {icon && <Ionicons name={icon} size={13} color={fg} />}
      <Text style={[u.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
}: {
  icon: IconName;
  title: string;
  body?: string;
}) {
  return (
    <View style={u.empty}>
      <View style={u.emptyIcon}>
        <Ionicons name={icon} size={24} color={x.rust} />
      </View>
      <Text style={u.emptyTitle}>{title}</Text>
      {!!body && <Text style={u.emptyBody}>{body}</Text>}
    </View>
  );
}

export function PillButton({
  label,
  onPress,
  disabled,
  variant = "solid",
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "solid" | "outline" | "coral";
  icon?: IconName;
}) {
  const outline = variant === "outline";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        u.button,
        variant === "solid" && { backgroundColor: x.action },
        variant === "coral" && { backgroundColor: "#EE6F5A" },
        outline && { borderWidth: 1.5, borderColor: c.teal },
        disabled && { opacity: 0.45 },
        pressed && { opacity: 0.8 },
      ]}
    >
      {icon && (
        <Ionicons name={icon} size={18} color={outline ? c.teal : c.white} />
      )}
      <Text style={[u.buttonText, { color: outline ? c.teal : c.white }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DateTile({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <View style={u.dateTile}>
      <Text style={u.dateMonth}>
        {d.toLocaleDateString([], { month: "short" }).toUpperCase()}
      </Text>
      <Text style={u.dateDay}>{d.getDate()}</Text>
    </View>
  );
}

export function Stepper({
  value,
  min,
  max,
  unit,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  const step = (by: number, label: string, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => onChange(Math.min(max, Math.max(min, value + by)))}
      style={[u.stepBtn, disabled && { opacity: 0.4 }]}
    >
      <Ionicons name={by < 0 ? "remove" : "add"} size={20} color={c.teal} />
    </Pressable>
  );
  return (
    <View style={u.stepper}>
      {step(-1, `Decrease ${unit}`, value <= min)}
      <Text style={u.stepValue}>
        {value} {value === 1 ? unit : `${unit}s`}
      </Text>
      {step(1, `Increase ${unit}`, value >= max)}
    </View>
  );
}

export const u = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  hero: { padding: 22, borderRadius: 26, overflow: "hidden" },
  blob: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  eyebrow: {
    color: c.peach,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  heroTitle: {
    color: c.white,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: "700",
    letterSpacing: -0.7,
    marginTop: 8,
  },
  heroBody: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    maxWidth: 300,
  },
  sectionIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: {
    fontSize: 21,
    fontWeight: "700",
    color: c.charcoal,
    letterSpacing: -0.5,
  },
  sectionSub: { color: c.muted, fontSize: 13, lineHeight: 19 },
  panel: {
    backgroundColor: x.panel,
    borderRadius: 24,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: x.line,
    shadowColor: "#6B4836",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    paddingHorizontal: 11,
    height: 28,
    borderRadius: 14,
  },
  pillText: { fontSize: 12, fontWeight: "700" },
  empty: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderRadius: 24,
    backgroundColor: x.panel,
    borderWidth: 1,
    borderColor: x.line,
    borderStyle: "dashed",
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: x.rustSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: c.charcoal },
  emptyBody: {
    fontSize: 13,
    lineHeight: 19,
    color: c.muted,
    textAlign: "center",
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 25,
  },
  buttonText: { fontSize: 15, fontWeight: "700" },
  dateTile: {
    width: 56,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: c.soft,
    alignItems: "center",
  },
  dateMonth: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
    color: c.coralBright,
  },
  dateDay: { fontSize: 24, lineHeight: 28, fontWeight: "700", color: c.teal },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: x.line,
    backgroundColor: c.white,
    padding: 6,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: { fontSize: 16, fontWeight: "700", color: c.charcoal },
});
