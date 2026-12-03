import React, { useState, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { card, IconButton, Logo, Screen, text } from "./ui";
import { useAppLayout } from "./layout";
import { colors as c } from "../theme";
import type { IconName } from "../features/data";

const ERROR = "#BA4034";

/** Shared frame for every sign-in, sign-up and recovery step. */
export function AuthShell({
  icon,
  title,
  subtitle,
  step,
  onBack,
  children,
  footer,
}: {
  icon: IconName;
  title: string;
  subtitle?: ReactNode;
  /** Current step and total, shown as a progress bar. */
  step?: [number, number];
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const layout = useAppLayout();
  const insets = useSafeAreaInsets();
  const back =
    onBack ??
    (() => (router.canGoBack() ? router.back() : router.replace("/")));
  return (
    <Screen
      width="reading"
      contentStyle={{ paddingHorizontal: 0, paddingBottom: 0, flexGrow: 1 }}
    >
      <LinearGradient
        colors={["#FFF9F3", "#FDEBDD", "#FFF8F2"]}
        style={{
          flexGrow: 1,
          minHeight: layout.height - insets.top,
          paddingBottom: insets.bottom + 20,
        }}
      >
        <View style={st.column}>
          <View style={st.topBar}>
            <IconButton
              icon="chevron-back"
              label="Back"
              onPress={back}
              color={c.teal}
              style={st.backButton}
            />
            <Logo />
            {step ? (
              <Text style={[text.muted, st.stepCount]}>
                {step[0]} of {step[1]}
              </Text>
            ) : (
              <View style={{ width: 44 }} />
            )}
          </View>
          {step && (
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: step[1], now: step[0] }}
              style={st.progress}
            >
              {Array.from({ length: step[1] }, (_, i) => (
                <View
                  key={i}
                  style={[
                    st.progressBar,
                    {
                      backgroundColor:
                        i < step[0] ? c.coralBright : "rgba(23,79,84,0.12)",
                    },
                  ]}
                />
              ))}
            </View>
          )}
          <View style={st.hero}>
            <View style={st.heroIcon}>
              <Ionicons name={icon} size={28} color={c.teal} />
            </View>
            <Text accessibilityRole="header" style={st.title}>
              {title}
            </Text>
            {!!subtitle && <Text style={st.subtitle}>{subtitle}</Text>}
          </View>
          <View style={st.card}>{children}</View>
          {footer && <View style={st.footer}>{footer}</View>}
          <Text style={st.tagline}>
            Adults 18+ only. Be kind. Respect every boundary.
          </Text>
        </View>
      </LinearGradient>
    </Screen>
  );
}

/** Inline error with an icon, announced to screen readers. */
export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <View style={st.error}>
      <Ionicons name="alert-circle" size={17} color={ERROR} />
      <Text accessibilityRole="alert" style={st.errorText}>
        {children}
      </Text>
    </View>
  );
}

/** Low-emphasis text action, for secondary choices under a form. */
export function TextLink({
  children,
  onPress,
  disabled,
  tone = "teal",
  icon,
}: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "teal" | "coral" | "muted";
  icon?: IconName;
}) {
  const color =
    tone === "coral" ? c.coralBright : tone === "muted" ? c.muted : c.teal;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        st.link,
        { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 },
      ]}
    >
      {icon && <Ionicons name={icon} size={16} color={color} />}
      <Text
        style={{
          color,
          fontSize: 14,
          fontWeight: tone === "muted" ? "500" : "700",
        }}
      >
        {children}
      </Text>
    </Pressable>
  );
}

export function OrDivider() {
  return (
    <View style={st.divider}>
      <View style={st.dividerLine} />
      <Text style={[text.muted, { fontSize: 12 }]}>or</Text>
      <View style={st.dividerLine} />
    </View>
  );
}

/** Pill showing which email a code was sent to, with a change action. */
export function EmailPill({
  email,
  onChange,
  disabled,
}: {
  email: string;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={st.pill}>
      <Ionicons name="mail" size={15} color={c.teal} />
      <Text numberOfLines={1} style={st.pillText}>
        {email}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use another email"
        disabled={disabled}
        onPress={onChange}
        hitSlop={8}
      >
        <Text style={{ color: c.coralBright, fontWeight: "700", fontSize: 13 }}>
          Change
        </Text>
      </Pressable>
    </View>
  );
}

/** One box per digit, backed by a single native input so paste and SMS/email autofill work. */
export function CodeInput({
  label,
  value,
  onChange,
  length = 6,
  editable = true,
  onSubmit,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  length?: number;
  editable?: boolean;
  onSubmit?: () => void;
  error?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 6 }}>
      <Text style={[text.label, { marginBottom: 9 }]}>{label}</Text>
      <View style={st.codeRow}>
        {Array.from({ length }, (_, i) => {
          const active =
            focused &&
            (i === value.length ||
              (i === length - 1 && value.length === length));
          const filled = i < value.length;
          return (
            <View
              key={i}
              style={[
                st.codeBox,
                filled && st.codeBoxFilled,
                active && st.codeBoxActive,
                error && { borderColor: ERROR },
              ]}
            >
              <Text style={st.codeDigit}>{value[i] ?? ""}</Text>
            </View>
          );
        })}
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={(next) =>
            onChange(next.replace(/\D/g, "").slice(0, length))
          }
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={length}
          editable={editable}
          caretHidden
          autoFocus
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmit}
          style={st.codeHidden}
        />
      </View>
    </View>
  );
}

/** Consent switch with a readable label and a link to the terms. */
export function ConsentRow({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={st.consent}>
      <Switch
        accessibilityLabel="Accept Terms and Community Guidelines"
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: "#E3D6CB", true: c.teal }}
        thumbColor={c.white}
        {...(Platform.OS === "web"
          ? { activeThumbColor: c.white, activeTrackColor: c.teal }
          : {})}
      />
      <Text style={[text.body, { flex: 1, fontSize: 13, lineHeight: 19 }]}>
        I accept the{" "}
        <Text
          accessibilityRole="link"
          onPress={() => router.push("/policies?section=terms")}
          style={st.inlineLink}
        >
          Terms and Community Guidelines
        </Text>{" "}
        and have read the{" "}
        <Text
          accessibilityRole="link"
          onPress={() => router.push("/policies?section=privacy")}
          style={st.inlineLink}
        >
          Privacy Policy
        </Text>
        .
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  column: {
    flex: 1,
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    paddingHorizontal: 22,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    marginBottom: 14,
  },
  backButton: {
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: "#F1E5DB",
  },
  stepCount: { width: 44, textAlign: "right", fontWeight: "600" },
  progress: { flexDirection: "row", gap: 6, marginBottom: 8 },
  progressBar: { flex: 1, height: 4, borderRadius: 2 },
  hero: { alignItems: "center", marginTop: 18, marginBottom: 22 },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#F6DCCD",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    shadowColor: "#E8775F",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 4,
  },
  title: {
    fontSize: 27,
    lineHeight: 33,
    fontWeight: "800",
    color: c.teal,
    letterSpacing: -0.6,
    textAlign: "center",
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: c.muted,
    textAlign: "center",
    maxWidth: 340,
  },
  card: { ...card, padding: 20, paddingBottom: 18, gap: 4 },
  footer: { marginTop: 18, gap: 4, alignItems: "center" },
  tagline: {
    color: c.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: "auto",
    paddingTop: 28,
  },
  error: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    borderRadius: 13,
    backgroundColor: "#FCEBE7",
    marginBottom: 12,
  },
  errorText: { flex: 1, color: ERROR, fontSize: 13, lineHeight: 19 },
  link: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 6,
    alignSelf: "stretch",
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#EAD9CC" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 8,
    maxWidth: "100%",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: "#EFE3D8",
    marginBottom: 18,
  },
  pillText: { flexShrink: 1, color: c.teal, fontWeight: "600", fontSize: 13 },
  codeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  codeBox: {
    flex: 1,
    maxWidth: 52,
    aspectRatio: 0.82,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.line,
    backgroundColor: "#FFFBF7",
    alignItems: "center",
    justifyContent: "center",
  },
  codeBoxFilled: { borderColor: "#CFDCD9", backgroundColor: "#F3F8F6" },
  codeBoxActive: { borderColor: c.coralBright, backgroundColor: c.white },
  codeDigit: { fontSize: 24, fontWeight: "800", color: c.teal },
  codeHidden: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: "transparent",
    fontSize: 1,
  },
  consent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: c.soft,
    marginBottom: 14,
  },
  inlineLink: { color: c.teal, fontWeight: "700" },
});
