import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors as c } from "../theme";
import { demoMode } from "../services/api";
import { useCurrentAccount } from "../services/account";
import type { IconName } from "./data";

export type TourTargetId = "airport" | "vibe" | "communities";

const STEPS: {
  id: TourTargetId;
  icon: IconName;
  title: string;
  body: string;
}[] = [
  {
    id: "airport",
    icon: "airplane",
    title: "Airport Mode",
    body: "Waiting for a flight? Turn on Airport Mode to meet travellers at the same airport for a coffee, a chat or a meal before boarding.",
  },
  {
    id: "vibe",
    icon: "sparkles",
    title: "Vibe Check",
    body: "Pick a few questions that matter to you. People answer them to say hello, and you see how well your choices line up.",
  },
  {
    id: "communities",
    icon: "people",
    title: "Communities",
    body: "Find your people in Social. Join communities around what you love, chat together and make plans as a group.",
  },
];

const STORAGE_KEY = "along-feature-tour-v1";
const native = Platform.OS !== "web";
type ViewRef = React.ComponentRef<typeof View>;
type Rect = { x: number; y: number; width: number; height: number };

type TourContext = {
  register: (id: TourTargetId, view: ViewRef | null) => void;
  start: () => void;
};
const Context = createContext<TourContext>({
  register: () => {},
  start: () => {},
});

/** Marks a view the tour can spotlight. */
export function TourTarget({
  id,
  children,
}: {
  id: TourTargetId;
  children: ReactNode;
}) {
  const { register } = useContext(Context);
  return (
    <View collapsable={false} ref={(view) => register(id, view)}>
      {children}
    </View>
  );
}

/** Starts the tour the first time this account sees a focused screen that calls it. */
export function useFeatureTourAutoStart() {
  const { start } = useContext(Context);
  const account = useCurrentAccount();
  const userId = demoMode ? "preview" : account.data?.user._id;
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      const key = `${STORAGE_KEY}:${userId}`;
      // Let the header and tab bar finish laying out before measuring.
      const timer = setTimeout(() => {
        void AsyncStorage.getItem(key).then((seen) => {
          if (cancelled || seen) return;
          void AsyncStorage.setItem(key, new Date().toISOString());
          start();
        });
      }, 700);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [userId, start]),
  );
}

export function FeatureTourProvider({ children }: { children: ReactNode }) {
  const targets = useRef(new Map<TourTargetId, ViewRef>());
  const [step, setStep] = useState<number | null>(null);
  const register = useCallback((id: TourTargetId, view: ViewRef | null) => {
    if (view) targets.current.set(id, view);
    else targets.current.delete(id);
  }, []);
  const start = useCallback(() => setStep(0), []);
  const getTarget = useCallback(
    (id: TourTargetId) => targets.current.get(id),
    [],
  );
  return (
    <Context.Provider value={{ register, start }}>
      <View style={{ flex: 1 }}>
        {children}
        {step !== null && (
          <TourOverlay
            step={step}
            key={step}
            getTarget={getTarget}
            onNext={() =>
              setStep((s) =>
                s === null || s >= STEPS.length - 1 ? null : s + 1,
              )
            }
            onSkip={() => setStep(null)}
          />
        )}
      </View>
    </Context.Provider>
  );
}

function TourOverlay({
  step,
  getTarget,
  onNext,
  onSkip,
}: {
  step: number;
  getTarget: (id: TourTargetId) => ViewRef | undefined;
  onNext: () => void;
  onSkip: () => void;
}) {
  const root = useRef<ViewRef>(null);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [hole, setHole] = useState<Rect | null>(null);
  const [measured, setMeasured] = useState(false);
  const [fade] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [reducedMotion, setReducedMotion] = useState(false);
  const info = STEPS[step];
  const last = step === STEPS.length - 1;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);
  }, []);

  // Measure the target relative to the overlay so headers, tab bars and side navs all line up.
  useEffect(() => {
    let cancelled = false;
    const target = getTarget(info.id);
    const timer = setTimeout(() => {
      const overlay = root.current;
      const done = (rect: Rect | null) => {
        if (cancelled) return;
        setHole(rect);
        setMeasured(true);
        AccessibilityInfo.announceForAccessibility?.(
          `${info.title}. ${info.body}`,
        );
      };
      if (!overlay || !target) return done(null);
      overlay.measureInWindow((ox, oy) => {
        target.measureInWindow((x, y, w, h) => {
          if (!w || !h) return done(null);
          const pad = 8;
          done({
            x: x - ox - pad,
            y: y - oy - pad,
            width: w + pad * 2,
            height: h + pad * 2,
          });
        });
      });
    }, 60);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [getTarget, width, height, info]);

  useEffect(() => {
    if (!measured) return;
    Animated.timing(fade, {
      toValue: 1,
      duration: reducedMotion ? 0 : 220,
      useNativeDriver: native,
    }).start();
    if (reducedMotion) return;
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: native,
      }),
    );
    pulse.setValue(0);
    loop.start();
    return () => loop.stop();
  }, [measured, reducedMotion, fade, pulse]);

  // A ring with a huge border dims everything except a rounded window over the target.
  const cover = Math.max(width, height) * 2;
  const radius = hole ? Math.min(hole.width, hole.height) / 2 : 0;
  const cardWidth = Math.min(width - 32, 380);
  const below = hole ? hole.y + hole.height / 2 < height / 2 : true;
  const cardLeft = hole
    ? Math.min(
        Math.max(16, hole.x + hole.width / 2 - cardWidth / 2),
        width - cardWidth - 16,
      )
    : (width - cardWidth) / 2;

  return (
    <View
      ref={root}
      collapsable={false}
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          last ? "Finish tour" : `Next: ${STEPS[step + 1].title}`
        }
        onPress={onNext}
        style={StyleSheet.absoluteFill}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: fade }]}
        >
          {hole ? (
            <>
              <View
                style={{
                  position: "absolute",
                  left: hole.x - cover,
                  top: hole.y - cover,
                  width: hole.width + cover * 2,
                  height: hole.height + cover * 2,
                  borderWidth: cover,
                  borderRadius: cover + radius,
                  borderColor: "rgba(9,38,42,0.78)",
                }}
              />
              <View style={[st.ring, rectStyle(hole, radius)]} />
              {!reducedMotion && (
                <Animated.View
                  style={[
                    st.ring,
                    rectStyle(hole, radius),
                    {
                      opacity: pulse.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.8, 0],
                      }),
                      transform: [
                        {
                          scale: pulse.interpolate({
                            inputRange: [0, 1],
                            outputRange: [1, 1.45],
                          }),
                        },
                      ],
                    },
                  ]}
                />
              )}
            </>
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "rgba(9,38,42,0.78)" },
              ]}
            />
          )}
          <View
            style={[
              st.card,
              { width: cardWidth, left: cardLeft },
              hole
                ? below
                  ? { top: hole.y + hole.height + 18 }
                  : { bottom: height - hole.y + 18 }
                : { top: height / 2 - 120 },
            ]}
          >
            <View style={st.cardHeader}>
              <View style={st.badge}>
                <Ionicons name={info.icon} size={20} color={c.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.eyebrow}>
                  New on Along · {step + 1} of {STEPS.length}
                </Text>
                <Text style={st.title}>{info.title}</Text>
              </View>
            </View>
            <Text style={st.body}>{info.body}</Text>
            <View style={st.cardFooter}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {STEPS.map((s, i) => (
                  <View
                    key={s.id}
                    style={[
                      st.dot,
                      i === step && {
                        width: 18,
                        backgroundColor: c.coralBright,
                      },
                    ]}
                  />
                ))}
              </View>
              <Text style={st.hint}>
                {last ? "Tap anywhere to start" : "Tap anywhere to continue"}
              </Text>
            </View>
          </View>
        </Animated.View>
      </Pressable>
      {!last && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip tour"
          onPress={onSkip}
          hitSlop={10}
          style={[st.skip, { top: insets.top + 12 }]}
        >
          <Text style={st.skipText}>Skip</Text>
        </Pressable>
      )}
    </View>
  );
}

function rectStyle(r: Rect, radius: number) {
  return {
    left: r.x,
    top: r.y,
    width: r.width,
    height: r.height,
    borderRadius: radius,
  };
}

const st = StyleSheet.create({
  ring: {
    position: "absolute",
    borderWidth: 2.5,
    borderColor: c.coralBright,
  },
  card: {
    position: "absolute",
    padding: 18,
    borderRadius: 22,
    backgroundColor: "#FFFDF9",
    gap: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: c.coralBright,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: c.teal,
    letterSpacing: -0.4,
  },
  body: { fontSize: 14, lineHeight: 21, color: c.charcoal },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#E3D6CB" },
  hint: { fontSize: 12, fontWeight: "600", color: c.muted },
  skip: {
    position: "absolute",
    right: 16,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  skipText: { color: c.white, fontWeight: "700", fontSize: 13 },
});
