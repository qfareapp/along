// Intercepted fictional fixtures; this script cannot contact a live API.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = process.env.RELEASE_QA_ORIGIN ?? "http://127.0.0.1:18119";
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const width of [390, 820]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage(),
      errors = [],
      requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/api/v1/")) {
        const path = url.pathname.slice(7);
        if (route.request().method() === "OPTIONS")
          return route.fulfill({
            status: 204,
            headers: {
              "access-control-allow-origin": origin,
              "access-control-allow-headers": "*",
              "access-control-allow-methods": "*",
            },
          });
        if (path.startsWith("/auth/password/")) {
          const body = route.request().postDataJSON();
          requests.push({ path, body });
          if (path.endsWith("/reset") && body.code !== "abcdef123456")
            return route.fulfill({
              status: 400,
              json: {
                error: {
                  message:
                    "The recovery code is incorrect or expired. Request a new code.",
                },
              },
            });
          return route.fulfill({ json: { data: { sent: true, reset: true } } });
        }
        return route.fulfill({
          status: 401,
          json: { error: "Sign in required" },
        });
      }
      if (url.origin !== origin) return route.abort();
      return route.continue();
    });
    await page.goto(`${origin}/auth?method=password`);
    await page
      .getByRole("button", { name: "Forgot password?", exact: true })
      .click();
    await page.getByText("Reset password", { exact: true }).waitFor();
    await page
      .getByRole("textbox", { name: "Email address", exact: true })
      .fill("invalid");
    await page
      .getByRole("button", { name: "Send recovery code", exact: true })
      .click();
    await page
      .getByText("Enter a valid email address.", { exact: true })
      .waitFor();
    assert.equal(requests.length, 0);
    await page
      .getByRole("textbox", { name: "Email address", exact: true })
      .fill("QA@Example.test");
    await page
      .getByRole("button", { name: "Send recovery code", exact: true })
      .click();
    await page
      .getByLabel("Recovery code", { exact: true })
      .fill("000000000000");
    await page
      .getByLabel("New password", { exact: true })
      .fill("my-new-test-password");
    await page
      .getByRole("button", { name: "Reset password", exact: true })
      .click();
    await page
      .getByText(
        "The recovery code is incorrect or expired. Request a new code.",
        { exact: true },
      )
      .waitFor();
    await page
      .getByLabel("Recovery code", { exact: true })
      .fill("abcdef123456");
    await page
      .getByRole("button", { name: "Reset password", exact: true })
      .click();
    await page
      .getByText(
        "Your password has been reset. Sign in with your new password.",
        { exact: true },
      )
      .waitFor();
    assert.equal(requests.length, 3);
    assert.equal(requests[0].body.email, "qa@example.test");
    assert.equal(
      await page.getByLabel("New password", { exact: true }).count(),
      0,
    );
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
      .getByRole("button", { name: "Forgot password?", exact: true })
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: recovery navigation, validation, generic request, invalid code, successful reset and return to sign-in.`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
