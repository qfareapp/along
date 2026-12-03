// Local intercepted fixtures: no request reaches the production API or an email provider.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = process.env.OTP_QA_ORIGIN ?? "http://127.0.0.1:18129";
const completion = {
  state: "quick_start_incomplete",
  activated: false,
  eligible: false,
  checks: { quickStart: false },
  missing: [],
  contactVerificationRequired: false,
  user: { name: "OTP Member", emailVerified: true, hasBirthDate: true },
  profile: {
    city: "",
    country: "India",
    photos: [],
    interests: [],
    onboarding: { currentStep: 1, quickStartCompleted: false, vibes: [] },
  },
};
const session = {
  accessToken: "fixture-access",
  refreshToken: "fixture-refresh",
  user: { id: "1".repeat(24), name: "OTP Member", emailVerified: true },
};
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const width of [390, 820])
    for (const method of ["otp", "new", "complete", "password"]) {
      const currentCompletion = structuredClone(completion);
      if (method === "complete")
        currentCompletion.profile.onboarding.quickStartCompleted = true;
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage(),
        errors = [],
        writes = [],
        authenticated = [];
      let deliveryUnavailable = true;
      page.on("pageerror", (error) => errors.push(error.message));
      await page.routeWebSocket("**/*", (socket) => socket.close());
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url()),
          path = url.pathname.slice(7);
        const data = (value) => route.fulfill({ json: { data: value } });
        if (url.pathname.startsWith("/api/v1/")) {
          if (route.request().method() === "OPTIONS")
            return route.fulfill({
              status: 204,
              headers: {
                "access-control-allow-origin": origin,
                "access-control-allow-headers": "*",
                "access-control-allow-methods": "*",
              },
            });
          if (
            route.request().headers().authorization === "Bearer fixture-access"
          )
            authenticated.push(path);
          if (path === "/auth/otp/request") {
            writes.push({ path, body: route.request().postDataJSON() });
            if (deliveryUnavailable) {
              deliveryUnavailable = false;
              return route.fulfill({
                status: 503,
                json: {
                  error: {
                    message:
                      "Email sign-in is temporarily unavailable. Please use your password or try again later.",
                  },
                },
              });
            }
            return data({
              requestId: "x".repeat(32),
              expiresIn: 300,
              resendAfter: 60,
            });
          }
          if (path === "/auth/otp/verify") {
            const body = route.request().postDataJSON();
            writes.push({ path, body });
            if (body.code !== "123456")
              return route.fulfill({
                status: 400,
                json: {
                  error: {
                    message:
                      "This sign-in code is incorrect, expired or already used. Request a new code.",
                  },
                },
              });
            return data(
              method === "new"
                ? {
                    isNewUser: true,
                    signupToken: "s".repeat(43),
                    expiresIn: 900,
                  }
                : { ...session, isNewUser: false },
            );
          }
          if (path === "/auth/otp/register") {
            writes.push({ path, body: route.request().postDataJSON() });
            return data({ ...session, isNewUser: true });
          }
          if (path === "/auth/login") {
            writes.push({ path, body: route.request().postDataJSON() });
            return data(session);
          }
          if (path === "/onboarding" || path === "/profile/completion")
            return data(currentCompletion);
          if (path === "/users/me")
            return data({
              user: {
                _id: "1".repeat(24),
                name: "OTP Member",
                emailVerified: true,
                status: "active",
              },
              profile: currentCompletion.profile,
              completion: currentCompletion,
            });
          if (path === "/airport/status")
            return data({
              nearbyAirport: null,
              session: null,
              decisions: [],
              notices: [],
            });
          return data([]);
        }
        return url.origin === origin ? route.continue() : route.abort();
      });
      await page.goto(
        `${origin}/auth${method === "password" ? "?method=password" : method === "new" ? "?mode=register" : ""}`,
      );
      if (method !== "password") {
        await page
          .getByRole("textbox", { name: "Email address", exact: true })
          .fill("invalid");
        await page
          .getByRole("button", { name: "Send email code", exact: true })
          .click();
        await page
          .getByText("Enter a valid email address.", { exact: true })
          .waitFor();
        assert.equal(writes.length, 0);
        await page
          .getByRole("textbox", { name: "Email address", exact: true })
          .fill("OTP@Example.test");
        await page
          .getByRole("button", { name: "Send email code", exact: true })
          .click();
        await page
          .getByText(
            "Email sign-in is temporarily unavailable. Please use your password or try again later.",
            { exact: true },
          )
          .waitFor();
        await page
          .getByRole("button", { name: "Send email code", exact: true })
          .click();
        await page
          .getByRole("textbox", { name: "Sign-in code", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: /^Resend code in/ })
            .isDisabled(),
          true,
        );
        await page
          .getByRole("textbox", { name: "Sign-in code", exact: true })
          .fill("000000");
        await page
          .getByRole("button", { name: "Verify and continue", exact: true })
          .click();
        await page
          .getByText(
            "This sign-in code is incorrect, expired or already used. Request a new code.",
            { exact: true },
          )
          .waitFor();
        await page
          .getByRole("textbox", { name: "Sign-in code", exact: true })
          .fill("123456");
        await page
          .getByRole("button", { name: "Verify and continue", exact: true })
          .click();
        assert.equal(writes[0].body.email, "otp@example.test");
        if (method === "new") {
          await page
            .getByRole("textbox", { name: "Your name", exact: true })
            .fill("OTP Member");
          await page
            .getByLabel("Date of birth", { exact: true })
            .fill("1995-01-01");
          await page
            .getByRole("button", { name: "Continue to setup", exact: true })
            .click();
          await page
            .getByText(
              "Please accept the Terms and Community Guidelines to continue.",
              { exact: true },
            )
            .waitFor();
          assert.ok(!writes.some((w) => w.path === "/auth/otp/register"));
          assert.equal(authenticated.length, 0);
          await page
            .getByRole("switch", {
              name: "Accept Terms and Community Guidelines",
              exact: true,
            })
            .check();
          await page
            .getByRole("button", { name: "Continue to setup", exact: true })
            .click();
        }
      } else {
        await page
          .getByRole("textbox", { name: "Email address", exact: true })
          .fill("otp@example.test");
        await page
          .getByRole("button", { name: "Continue", exact: true })
          .click();
        await page
          .getByLabel("Password", { exact: true })
          .fill("fixture-password-123");
        await page
          .getByRole("button", { name: "Sign In", exact: true })
          .click();
      }
      await page.waitForURL(
        (url) =>
          url.pathname === (method === "complete" ? "/profile" : "/onboarding"),
      );
      if (method === "complete")
        await page.getByText("Your profile", { exact: true }).waitFor();
      assert.ok(authenticated.includes("/onboarding"));
      if (method === "new") {
        const registration = writes.find(
          (w) => w.path === "/auth/otp/register",
        ).body;
        assert.equal(registration.birthDate, "1995-01-01");
        assert.equal(registration.acceptTerms, true);
        assert.equal(registration.acceptGuidelines, true);
        assert.equal(registration.password, undefined);
      }
      const saved = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("along-preview-v1")),
      );
      assert.equal(saved.state.welcomed, true);
      assert.equal(saved.state.name, "OTP Member");
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${width}px ${method}: ${method === "new" ? "email verification, consent and signup continue to setup" : method === "complete" ? "existing member opens profile" : "sign-in resumes unfinished setup"}; validation and session storage checked.`,
      );
      await context.close();
    }
} finally {
  await browser.close();
}
