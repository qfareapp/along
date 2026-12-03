import React, { useRef, useState } from "react";
import DateTimeField from "../components/DateTimeField";
import { adultBirthDateLimit, parseLocalDate } from "../components/dateTime";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Field, Notice } from "../components/ui";
import {
  AuthShell,
  ConsentRow,
  FormError,
  OrDivider,
  TextLink,
} from "../components/AuthShell";
import { api, demoMode } from "../services/api";
import { colors as c } from "../theme";
import { finishMemberSignIn } from "../services/memberSignIn";
import { useQueryClient } from "@tanstack/react-query";
import EmailOtpLogin from "./EmailOtpLogin";

const formSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email("Enter a valid email.").max(254))
    .transform((value) => value.toLowerCase()),
  password: z.string().min(10, "Use at least 10 characters.").max(72),
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(60),
  birthDate: z.string().refine((value) => {
    const date = parseLocalDate(value);
    return (
      !!date &&
      value <= adultBirthDateLimit() &&
      date.getFullYear() >= new Date().getFullYear() - 120
    );
  }, "Enter a valid date of birth. Along is for adults 18 and over."),
});
type Values = z.infer<typeof formSchema>;
export default function Auth() {
  const { method } = useLocalSearchParams<{ method?: string }>();
  return method === "password" ? <PasswordAuth /> : <EmailOtpLogin />;
}
function PasswordAuth() {
  const params = useLocalSearchParams<{
    mode?: string;
    reason?: string;
    onboarding?: string;
  }>();
  const client = useQueryClient();
  const register = false;
  const [step, setStep] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const steps: (keyof Values)[] = register
    ? ["email", "password", "name", "birthDate"]
    : ["email", "password"];
  const fieldName = steps[step];
  const lastStep = step === steps.length - 1;
  const [error, setError] = useState(
    params.reason === "access_changed"
      ? "Your account access or session has changed. Sign in again, or contact support to appeal a restriction."
      : "",
  );
  const {
    control,
    trigger,
    getValues,
    clearErrors,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: "", password: "", name: "", birthDate: "" },
  });
  const [busy, setBusy] = useState(false);
  const advancing = useRef(false);
  const titles = {
    email: register ? "Let’s start with your email." : "Welcome back",
    password: register ? "Make it yours." : "Enter your password",
    name: "What should we call you?",
    birthDate: "When’s your birthday?",
  };
  const descriptions = {
    email: register
      ? "A little closer to your kind of people."
      : "Sign in to pick up where you left off.",
    password: register
      ? "Choose a password with 10–72 characters."
      : `Signing in as ${getValues("email").trim()}`,
    name: "Your first name is all we need.",
    birthDate: "Your birthday stays private. Along is for adults 18 and over.",
  };
  async function next() {
    if (advancing.current) return;
    advancing.current = true;
    setBusy(true);
    try {
      if (!(await trigger(fieldName))) return;
      setError("");
      if (!lastStep) {
        setStep(step + 1);
        setShowPassword(false);
        return;
      }
      await submit(getValues());
    } finally {
      advancing.current = false;
      setBusy(false);
    }
  }
  function back() {
    if (busy) return;
    setError("");
    setShowPassword(false);
    if (step > 0) setStep(step - 1);
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  }
  async function submit(values: Values) {
    setError("");
    if (register && !acceptedPolicies) {
      setError(
        "Please agree to the Terms and Community Guidelines before creating your account.",
      );
      return;
    }
    const parsed = (
      register ? formSchema : formSchema.pick({ email: true, password: true })
    ).safeParse(values);
    if (!parsed.success) {
      const invalid = parsed.error.issues[0]?.path[0] as keyof Values;
      const index = steps.indexOf(invalid);
      if (index >= 0) setStep(index);
      await trigger(invalid);
      return;
    }
    try {
      const result = await api<{
        accessToken: string;
        refreshToken: string;
        user: { name: string };
      }>(`/auth/${register ? "register" : "login"}`, {
        method: "POST",
        body: JSON.stringify({
          ...parsed.data,
          ...(register ? { acceptTerms: true } : {}),
        }),
      });
      await finishMemberSignIn(result, client, register);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    }
  }
  return (
    <AuthShell
      onBack={back}
      step={[step + 1, steps.length]}
      icon={
        fieldName === "password"
          ? "lock-closed-outline"
          : "person-circle-outline"
      }
      title={titles[fieldName]}
      subtitle={descriptions[fieldName]}
      footer={
        <>
          {!register && (
            <>
              <OrDivider />
              <Button
                variant="outline"
                icon="mail-outline"
                disabled={busy}
                onPress={() => router.push("/otp-login")}
              >
                Sign in with email code
              </Button>
            </>
          )}
          <TextLink
            tone="coral"
            disabled={busy}
            onPress={() => router.replace("/auth")}
          >
            {register
              ? "Already a member? Sign in"
              : "New here? Create an account"}
          </TextLink>
          {demoMode && (
            <>
              <Notice>
                Sign in uses your connected server. You can also explore the
                design preview without an account.
              </Notice>
              <TextLink onPress={() => router.replace("/onboarding")}>
                Explore the preview
              </TextLink>
            </>
          )}
          <TextLink
            tone="muted"
            onPress={() => router.push("/policies?section=privacy")}
          >
            Privacy Policy
          </TextLink>
        </>
      }
    >
      <Controller
        key={fieldName}
        control={control}
        name={fieldName}
        render={({ field: { value, onChange, onBlur } }) =>
          fieldName === "birthDate" ? (
            <DateTimeField
              label="Date of birth"
              mode="date"
              value={value}
              onChange={(value) => {
                onChange(value);
                clearErrors(fieldName);
                setError("");
              }}
              onBlur={onBlur}
              maximumDate={adultBirthDateLimit()}
              error={errors[fieldName]?.message}
            />
          ) : (
            <Field
              label={
                {
                  name: "First name",
                  birthDate: "Date of birth",
                  email: "Email address",
                  password: "Password",
                }[fieldName]
              }
              icon={
                fieldName === "email"
                  ? "mail-outline"
                  : fieldName === "password"
                    ? "lock-closed-outline"
                    : "person-outline"
              }
              trailing={
                fieldName === "password" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? "Hide password" : "Show password"
                    }
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={6}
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
                ) : undefined
              }
              value={value}
              onChangeText={(value) => {
                onChange(value);
                clearErrors(fieldName);
                setError("");
              }}
              onBlur={onBlur}
              placeholder={
                fieldName === "email"
                  ? "you@example.com"
                  : fieldName === "password"
                    ? "At least 10 characters"
                    : "Your first name"
              }
              autoCapitalize={fieldName === "name" ? "words" : "none"}
              keyboardType={fieldName === "email" ? "email-address" : "default"}
              secureTextEntry={fieldName === "password" && !showPassword}
              editable={!busy}
              autoCorrect={false}
              autoFocus={step > 0}
              autoComplete={
                fieldName === "email"
                  ? "email"
                  : fieldName === "password"
                    ? register
                      ? "new-password"
                      : "current-password"
                    : "given-name"
              }
              returnKeyType={lastStep ? "go" : "next"}
              onSubmitEditing={() => void next()}
              error={errors[fieldName]?.message}
            />
          )
        }
      />
      {!register && (
        <View
          style={{ alignItems: "flex-end", marginTop: -10, marginBottom: 6 }}
        >
          <TextLink
            disabled={busy}
            onPress={() => router.push("/recover-password")}
          >
            Forgot password?
          </TextLink>
        </View>
      )}
      <FormError>{error}</FormError>
      {register && lastStep && (
        <ConsentRow value={acceptedPolicies} onChange={setAcceptedPolicies} />
      )}
      <Button loading={busy} onPress={() => void next()}>
        {lastStep ? (register ? "Create Account" : "Sign In") : "Continue"}
      </Button>
    </AuthShell>
  );
}
