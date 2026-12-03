import React, { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button, Field, text } from "../components/ui";
import {
  AuthShell,
  CodeInput,
  ConsentRow,
  EmailPill,
  FormError,
  OrDivider,
  TextLink,
} from "../components/AuthShell";
import { api } from "../services/api";
import DateTimeField from "../components/DateTimeField";
import { adultBirthDateLimit, parseLocalDate } from "../components/dateTime";
import {
  finishMemberSignIn,
  type MemberSession,
} from "../services/memberSignIn";

export default function EmailOtpLogin() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [requestId, setRequestId] = useState("");
  const [signupToken, setSignupToken] = useState("");
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    reason === "access_changed"
      ? "Your account access or session has changed. Sign in again, or contact support to appeal a restriction."
      : "",
  );
  const [seconds, setSeconds] = useState(0);
  const pending = useRef(false);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(
      () => setSeconds((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [seconds]);
  async function submit(verify: boolean) {
    if (pending.current || (!verify && seconds > 0)) return;
    const normalized = email.trim().toLowerCase();
    setError("");
    if (!z.email().max(254).safeParse(normalized).success) {
      setError("Enter a valid email address.");
      return;
    }
    if (verify && !/^\d{6}$/.test(code.trim())) {
      setError("Enter the six-digit code from your email.");
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      if (verify) {
        const result = await api<
          | (MemberSession & { isNewUser: false })
          | { isNewUser: true; signupToken: string }
        >("/auth/otp/verify", {
          method: "POST",
          body: JSON.stringify({ requestId, code: code.trim() }),
        });
        setCode("");
        setRequestId("");
        if (result.isNewUser) setSignupToken(result.signupToken);
        else await finishMemberSignIn(result, client, false, true);
      } else {
        const result = await api<{ requestId: string; resendAfter: number }>(
          "/auth/otp/request",
          { method: "POST", body: JSON.stringify({ email: normalized }) },
        );
        setEmail(normalized);
        setRequestId(result.requestId);
        setCode("");
        setSeconds(result.resendAfter);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not sign in. Please try again.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function createAccount() {
    if (pending.current) return;
    setError("");
    if (name.trim().length < 2 || name.trim().length > 60) {
      setError("Enter a name with 2 to 60 characters.");
      return;
    }
    const date = parseLocalDate(birthDate);
    if (
      !date ||
      birthDate > adultBirthDateLimit() ||
      date.getFullYear() < new Date().getFullYear() - 120
    ) {
      setError("Enter a valid date of birth. Along is for adults 18 and over.");
      return;
    }
    if (!accepted) {
      setError("Please accept the Terms and Community Guidelines to continue.");
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const result = await api<MemberSession>("/auth/otp/register", {
        method: "POST",
        body: JSON.stringify({
          signupToken,
          name: name.trim(),
          birthDate,
          acceptTerms: true,
          acceptGuidelines: true,
        }),
      });
      await finishMemberSignIn(result, client, false, true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not create your account. Please try again.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function startAgain() {
    setSignupToken("");
    setRequestId("");
    setCode("");
    setError("");
    setSeconds(0);
    setName("");
    setBirthDate("");
    setAccepted(false);
  }
  const stage = signupToken ? "profile" : requestId ? "code" : "email";
  function back() {
    if (busy) return;
    if (stage !== "email") startAgain();
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  }
  return (
    <AuthShell
      onBack={back}
      icon={
        stage === "profile"
          ? "sparkles-outline"
          : stage === "code"
            ? "mail-open-outline"
            : "mail-outline"
      }
      title={
        stage === "profile"
          ? "Welcome to Along"
          : stage === "code"
            ? "Check your inbox"
            : "Continue with email"
      }
      subtitle={
        stage === "profile"
          ? "Your email is verified. Let’s get to know you."
          : stage === "code"
            ? "We sent a 6-digit code. It expires in five minutes."
            : "New here or coming back? One code signs you up or signs you in."
      }
      footer={
        stage === "profile" ? (
          <TextLink tone="muted" disabled={busy} onPress={startAgain}>
            Start again
          </TextLink>
        ) : (
          <>
            <OrDivider />
            <Button
              variant="outline"
              icon="key-outline"
              disabled={busy}
              onPress={() => router.replace("/auth?method=password")}
            >
              Use password instead
            </Button>
            <TextLink
              tone="muted"
              onPress={() => router.push("/policies?section=privacy")}
            >
              Privacy Policy
            </TextLink>
          </>
        )
      }
    >
      {stage === "profile" ? (
        <>
          <Field
            label="Your name"
            icon="person-outline"
            placeholder="Your first name"
            value={name}
            onChangeText={setName}
            maxLength={60}
            editable={!busy}
            autoCapitalize="words"
            autoComplete="given-name"
          />
          <DateTimeField
            label="Date of birth"
            mode="date"
            value={birthDate}
            onChange={setBirthDate}
            maximumDate={adultBirthDateLimit()}
          />
          <Text style={[text.muted, { marginTop: -6, marginBottom: 14 }]}>
            Your birthday stays private. Along is for adults 18 and over.
          </Text>
          <ConsentRow value={accepted} onChange={setAccepted} disabled={busy} />
          <FormError>{error}</FormError>
          <Button loading={busy} onPress={() => void createAccount()}>
            Continue to setup
          </Button>
        </>
      ) : stage === "code" ? (
        <>
          <EmailPill email={email} onChange={startAgain} disabled={busy} />
          <CodeInput
            label="Sign-in code"
            value={code}
            onChange={setCode}
            editable={!busy}
            error={!!error}
            onSubmit={() => void submit(true)}
          />
          <Text style={[text.muted, { fontSize: 12, marginVertical: 10 }]}>
            Can’t find it? Check your spam or promotions folder.
          </Text>
          <FormError>{error}</FormError>
          <Button loading={busy} onPress={() => void submit(true)}>
            Verify and continue
          </Button>
          <TextLink
            icon="refresh"
            disabled={busy || seconds > 0}
            onPress={() => void submit(false)}
          >
            {seconds > 0 ? `Resend code in ${seconds}s` : "Resend code"}
          </TextLink>
        </>
      ) : (
        <>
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
          <FormError>{error}</FormError>
          <Button
            icon="paper-plane-outline"
            loading={busy}
            onPress={() => void submit(false)}
          >
            Send email code
          </Button>
        </>
      )}
    </AuthShell>
  );
}
