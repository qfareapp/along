import React, { Component, useEffect, type ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import Constants from "expo-constants";
import { api, demoMode } from "../services/api";

function report(error: unknown, kind: "render" | "uncaught" | "promise") {
  if (demoMode) return;
  const name = error instanceof Error ? error.name : "Unknown";
  const errorType = [
    "Error",
    "TypeError",
    "RangeError",
    "ReferenceError",
    "SyntaxError",
  ].includes(name)
    ? name
    : "Unknown";
  // Only coarse type/build/platform are sent, never messages/stacks or personal data.
  void api("/diagnostics", {
    method: "POST",
    body: JSON.stringify({
      kind,
      errorType,
      platform: Platform.OS,
      version: Constants.expoConfig?.version ?? "0.0.0",
    }),
  }).catch(() => {});
}
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    report(error, "render");
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: 32,
          backgroundColor: "#FFFAF5",
          gap: 20,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ fontSize: 24, color: "#015D5E" }}
        >
          Let’s try that again
        </Text>
        <Text>Something went wrong while opening this screen.</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ failed: false })}
          style={{ padding: 16, backgroundColor: "#015D5E", borderRadius: 12 }}
        >
          <Text style={{ color: "white", textAlign: "center" }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}
type ErrorUtils = {
  getGlobalHandler: () => (error: Error, isFatal?: boolean) => void;
  setGlobalHandler: (
    handler: (error: Error, isFatal?: boolean) => void,
  ) => void;
};
export function ErrorReporting() {
  useEffect(() => {
    const utils = (
      globalThis as typeof globalThis & { ErrorUtils?: ErrorUtils }
    ).ErrorUtils;
    const previous = utils?.getGlobalHandler();
    if (utils && previous)
      utils.setGlobalHandler((error, isFatal) => {
        report(error, "uncaught");
        previous(error, isFatal);
      });
    const rejection = (event: PromiseRejectionEvent) =>
      report(event.reason, "promise");
    if (Platform.OS === "web")
      globalThis.addEventListener("unhandledrejection", rejection);
    return () => {
      if (utils && previous) utils.setGlobalHandler(previous);
      if (Platform.OS === "web")
        globalThis.removeEventListener("unhandledrejection", rejection);
    };
  }, []);
  return null;
}
