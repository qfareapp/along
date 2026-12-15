import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colors as c } from "../theme";

/** One pass of the intro: two dots meet, become a heart, the logo appears. */
export const LOADING_CYCLE_MS = 3000;
const BOUNCE_MS = 1100;
const useNativeDriver = Platform.OS !== "web";

type Keyframe = [at: number, value: number];

/** Samples CSS-style keyframes, easing each segment, into an interpolation. */
function track(
  progress: Animated.Value,
  frames: Keyframe[],
  easing: (t: number) => number,
  phase = 0,
) {
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  for (let i = 0; i <= 200; i++) {
    const x = i / 200;
    const t = (x - phase + 1) % 1;
    const next = frames.findIndex(([at]) => at >= t);
    let value: number;
    if (next === 0) value = frames[0][1];
    else if (next === -1) value = frames[frames.length - 1][1];
    else {
      const [fromAt, from] = frames[next - 1];
      const [toAt, to] = frames[next];
      value = from + (to - from) * easing((t - fromAt) / (toAt - fromAt));
    }
    inputRange.push(x);
    outputRange.push(value);
  }
  return progress.interpolate({ inputRange, outputRange });
}

const intro = Easing.bezier(0.2, 0.7, 0.2, 1);
const bounce = Easing.bezier(0.42, 0, 0.58, 1);

function useLoop(duration: number, enabled: boolean) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!enabled) return;
    value.setValue(0);
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [duration, enabled, value]);
  return value;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => sub.remove();
  }, []);
  return reduced;
}

function meetingDot(progress: Animated.Value, side: -1 | 1) {
  return {
    opacity: track(
      progress,
      [
        [0, 0],
        [0.06, 1],
        [0.24, 1],
        [0.3, 0],
      ],
      intro,
    ),
    transform: [
      {
        translateX: track(
          progress,
          [
            [0, 150 * side],
            [0.24, 13 * side],
            [0.3, 0],
          ],
          intro,
        ),
      },
      {
        scale: track(
          progress,
          [
            [0.24, 1],
            [0.3, 0.5],
          ],
          intro,
        ),
      },
    ],
  };
}

function heart(progress: Animated.Value) {
  const move = (to: number) =>
    track(
      progress,
      [
        [0.56, 0],
        [0.66, to],
      ],
      intro,
    );
  return {
    opacity: track(
      progress,
      [
        [0.26, 0],
        [0.33, 1],
        [0.66, 1],
        [0.71, 0],
      ],
      intro,
    ),
    transform: [
      { translateX: move(-26) },
      { translateY: move(-4) },
      {
        scale: track(
          progress,
          [
            [0.26, 0],
            [0.33, 1.14],
            [0.38, 0.94],
            [0.43, 1.08],
            [0.48, 1],
            [0.56, 1],
            [0.66, 0.467],
          ],
          intro,
        ),
      },
    ],
  };
}

function logo(progress: Animated.Value) {
  const settle = (from: number, to: number) =>
    track(
      progress,
      [
        [0.58, from],
        [0.68, to],
      ],
      intro,
    );
  return {
    opacity: track(
      progress,
      [
        [0.58, 0],
        [0.68, 1],
        [0.94, 1],
        [1, 0],
      ],
      intro,
    ),
    transform: [{ translateY: settle(10, 0) }, { scale: settle(0.97, 1) }],
  };
}

function bouncingDot(progress: Animated.Value, delayMs: number) {
  const phase = delayMs / BOUNCE_MS;
  const frames = (rest: number, peak: number): Keyframe[] => [
    [0, rest],
    [0.4, peak],
    [0.8, rest],
    [1, rest],
  ];
  return {
    opacity: track(progress, frames(0.55, 1), bounce, phase),
    transform: [{ translateY: track(progress, frames(0, -9), bounce, phase) }],
  };
}

export function LoadingScreen({
  message = "Getting your plans ready…",
}: {
  message?: string;
}) {
  const reduced = useReducedMotion();
  const animate = reduced === false;
  const cycle = useLoop(LOADING_CYCLE_MS, animate);
  const bouncing = useLoop(BOUNCE_MS, animate);
  const blobTurn = useLoop(24000, animate);

  return (
    <View testID="loading-screen" style={styles.screen}>
      <Animated.View
        aria-hidden
        style={[
          styles.blob,
          animate && {
            transform: [
              {
                rotate: blobTurn.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0deg", "360deg"],
                }),
              },
            ],
          },
        ]}
      />
      <View aria-hidden style={styles.ring} />
      <View aria-hidden style={styles.speck} />

      <View style={styles.stage}>
        {animate && (
          <>
            <Animated.View
              aria-hidden
              style={[
                styles.meetingDot,
                { backgroundColor: c.teal },
                meetingDot(cycle, -1),
              ]}
            />
            <Animated.View
              aria-hidden
              style={[
                styles.meetingDot,
                { backgroundColor: c.coral },
                meetingDot(cycle, 1),
              ]}
            />
            <Animated.Image
              aria-hidden
              source={require("../../assets/loading/heart.webp")}
              fadeDuration={0}
              style={[styles.heart, heart(cycle)]}
            />
          </>
        )}
        <Animated.Image
          accessibilityLabel="Along — Do Life Together"
          source={require("../../assets/loading/logo.webp")}
          fadeDuration={0}
          resizeMode="contain"
          style={[styles.logo, animate && logo(cycle)]}
        />

        <Animated.View
          style={[
            styles.status,
            animate && {
              opacity: track(
                cycle,
                [
                  [0.66, 0],
                  [0.74, 1],
                  [0.94, 1],
                  [1, 0],
                ],
                intro,
              ),
            },
          ]}
        >
          <View aria-hidden style={styles.dots}>
            {[c.teal, c.coral, c.peach].map((color, index) => (
              <Animated.View
                key={color}
                style={[
                  styles.dot,
                  { backgroundColor: color },
                  animate && bouncingDot(bouncing, index * 150),
                ]}
              />
            ))}
          </View>
          <Text role="status" style={styles.message}>
            {message}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: "100%",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.ivory,
  },
  blob: {
    position: "absolute",
    right: -130,
    top: -120,
    width: 360,
    height: 360,
    backgroundColor: c.peach,
    borderTopLeftRadius: 192,
    borderTopRightRadius: 160,
    borderBottomRightRadius: 180,
    borderBottomLeftRadius: 168,
  },
  ring: {
    position: "absolute",
    left: -90,
    bottom: 70,
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 22,
    borderColor: "rgba(244,119,104,0.16)",
  },
  speck: {
    position: "absolute",
    right: 54,
    bottom: 150,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: c.coral,
  },
  stage: { width: 280, height: 110, marginBottom: 30 },
  meetingDot: {
    position: "absolute",
    left: 129,
    top: 44,
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  heart: { position: "absolute", left: 80, top: -1, width: 120, height: 112 },
  logo: { width: 280, height: 110 },
  status: {
    position: "absolute",
    top: 168,
    left: -20,
    right: -20,
    alignItems: "center",
    gap: 18,
  },
  dots: { flexDirection: "row", alignItems: "center", gap: 10, height: 24 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  message: {
    fontSize: 14,
    fontWeight: "500",
    letterSpacing: 0.14,
    textAlign: "center",
    color: "#3F4C53",
  },
});
