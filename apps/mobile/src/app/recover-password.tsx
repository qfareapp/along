import React, { useState } from "react";
import { Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { z } from "zod";
import { Button, Field, text } from "../components/ui";
import {
  AuthShell,
  EmailPill,
  FormError,
  TextLink,
} from "../components/AuthShell";
import { colors as c } from "../theme";
import { api } from "../services/api";

export default function RecoverPassword() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [requested, setRequested] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(reset: boolean) {
    if (busy) return;
    setError("");
    const normalized = email.trim().toLowerCase();
    if (!z.email().safeParse(normalized).success) {
      setError("Enter a valid email address.");
      return;
    }
    if (
      reset &&
      (!/^[a-f0-9]{12}$/i.test(code.trim()) ||
        password.length < 10 ||
        password.length > 72)
    ) {
      setError(
        "Enter the 12-character code and a password of 10–72 characters.",
      );
      return;
    }
    setBusy(true);
    try {
      await api(`/auth/password/${reset ? "reset" : "request"}`, {
        method: "POST",
        body: JSON.stringify({
          email: normalized,
          ...(reset ? { code: code.trim().toLowerCase(), password } : {}),
        }),
      });
      if (reset) {
        setDone(true);
        setPassword("");
        setCode("");
      } else setRequested(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const [showPassword, setShowPassword] = useState(false);
  return (
    <AuthShell
      icon={
        done
          ? "checkmark-circle-outline"
          : requested
            ? "shield-checkmark-outline"
            : "lock-closed-outline"
      }
      title={done ? "Password updated" : "Reset password"}
      subtitle={
        done
          ? "Your password has been reset. Sign in with your new password."
          : requested
            ? "Enter the recovery code from your email and choose a new password."
            : "Use the email address you registered with Along and we’ll send you a recovery code."
      }
      footer={
        !done && (
          <TextLink
            icon="arrow-back"
            tone="muted"
            disabled={busy}
            onPress={() => router.replace("/auth?method=password")}
          >
            Back to sign in
          </TextLink>
        )
      }
    >
      {done ? (
        <Button
          icon="log-in-outline"
          onPress={() => router.replace("/auth?method=password")}
        >
          Sign in
        </Button>
      ) : (
        <>
          {requested ? (
            <EmailPill
              email={email.trim().toLowerCase()}
              disabled={busy}
              onChange={() => {
                setRequested(false);
                setCode("");
                setPassword("");
                setError("");
              }}
            />
          ) : (
            <Field
              label="Email address"
              icon="mail-outline"
              placeholder="you@example.com"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setError("");
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              editable={!busy}
              returnKeyType="send"
              onSubmitEditing={() => void submit(false)}
            />
          )}
          {requested && (
            <>
              <Field
                label="Recovery code"
                icon="keypad-outline"
                placeholder="12-character code"
                value={code}
                onChangeText={(value) => {
                  setCode(value);
                  setError("");
                }}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={12}
                editable={!busy}
                style={{ letterSpacing: 2, fontWeight: "700", color: c.teal }}
              />
              <Field
                label="New password"
                icon="lock-closed-outline"
                placeholder="10–72 characters"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setError("");
                }}
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                maxLength={72}
                editable={!busy}
                onSubmitEditing={() => void submit(true)}
                trailing={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? "Hide password" : "Show password"
                    }
                    onPress={() => setShowPassword(!showPassword)}
                    style={{
                      width: 44,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={20}
                      color={c.muted}
                    />
                  </Pressable>
                }
              />
              <Text
                style={[
                  text.muted,
                  { fontSize: 12, marginTop: -6, marginBottom: 12 },
                ]}
              >
                The code expires in 15 minutes. Check your spam folder if it
                hasn’t arrived.
              </Text>
            </>
          )}
          <FormError>{error}</FormError>
          {requested ? (
            <>
              <Button loading={busy} onPress={() => void submit(true)}>
                Reset password
              </Button>
              <TextLink
                icon="refresh"
                disabled={busy}
                onPress={() => void submit(false)}
              >
                Send another code
              </TextLink>
            </>
          ) : (
            <Button
              icon="paper-plane-outline"
              loading={busy}
              onPress={() => void submit(false)}
            >
              Send recovery code
            </Button>
          )}
        </>
      )}
    </AuthShell>
  );
}
