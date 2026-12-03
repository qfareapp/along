// Intercepted fictional fixtures only; all external requests and sockets are blocked.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
const origin = process.env.RELEASE_QA_ORIGIN ?? "http://127.0.0.1:18119";
const me = "1".repeat(24),
  other = "2".repeat(24),
  thread = "3".repeat(24);
const member = {
  id: other,
  name: "QA Friend",
  identityVerified: false,
  photoId: null,
};
const completion = {
  state: "ready_for_discovery",
  activated: true,
  eligible: true,
  checks: { quickStart: true },
  missing: [],
  contactVerificationRequired: false,
  user: { name: "QA Member", emailVerified: true, hasBirthDate: true },
  profile: {
    city: "Test city",
    photos: [],
    interests: [],
    onboarding: { currentStep: 6, quickStartCompleted: true },
  },
};
const message = (id, text, own = false) => ({
  id,
  text,
  own,
  createdAt: "2026-11-24T00:00:00.000Z",
  readAt: null,
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
let currentPage, currentErrors;
try {
  for (const width of [390, 820]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() =>
      localStorage.setItem(
        "along-preview-v1",
        JSON.stringify({
          state: { welcomed: true, name: "QA Member", blocked: [] },
          version: 0,
        }),
      ),
    );
    const page = await context.newPage(),
      errors = [],
      sends = [];
    currentPage = page;
    currentErrors = errors;
    let accepted = false;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (entry) => {
      if (entry.type() === "error")
        console.error("Fixture browser console:", entry.text());
    });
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
        if (path === "/users/me")
          return data({
            user: { _id: me, name: "QA Member", status: "active" },
            profile: completion.profile,
            completion,
          });
        if (path === "/profile/completion" || path === "/onboarding")
          return data(completion);
        if (path === `/games/conversation/${thread}`)
          return data({ sessions: [], invitations: [], canInvite: true });
        if (path === "/conversations/inbox")
          return data(
            url.searchParams.has("cursor")
              ? {
                  items: [
                    {
                      id: thread,
                      matchedAt: "2026-11-24T00:00:00.000Z",
                      member,
                      lastMessage: message(
                        "5".repeat(24),
                        "Latest fixture message",
                      ),
                      unread: 1,
                    },
                  ],
                  nextCursor: null,
                  totalUnread: 1,
                }
              : { items: [], nextCursor: "fixture-next-page", totalUnread: 1 },
          );
        if (path === `/conversations/${thread}/messages`) {
          const body = route.request().postDataJSON();
          sends.push(body);
          if (!accepted) {
            accepted = true;
            return route.fulfill({
              status: 503,
              json: {
                error: {
                  message: "Fixture connection interruption. Try again.",
                },
              },
            });
          }
          return data(message("6".repeat(24), body.text, true));
        }
        if (path === `/conversations/${thread}`)
          return data({
            id: thread,
            member,
            canSend: true,
            matchedAt: "2026-11-24T00:00:00.000Z",
            nextBefore: url.searchParams.has("before") ? null : "5".repeat(24),
            messages: url.searchParams.has("before")
              ? [message("4".repeat(24), "Older fixture message")]
              : [message("5".repeat(24), "Latest fixture message")],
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
    await page.goto(`${origin}/chat`);
    await page
      .getByRole("button", { name: "More conversations", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Conversation with QA Friend, 1 unread",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Earlier messages", exact: true })
      .click();
    await page.getByText("Older fixture message", { exact: true }).waitFor();
    await page
      .getByText("Latest fixture message", { exact: true })
      .last()
      .waitFor();
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .fill("Retry this fixture message");
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await page
      .getByText("Fixture connection interruption. Try again.", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await page
      .getByText("Retry this fixture message", { exact: true })
      .waitFor();
    assert.equal(sends.length, 2);
    assert.ok(sends[0].clientId);
    assert.equal(sends[0].clientId, sends[1].clientId);
    assert.equal(
      await page
        .getByText("Retry this fixture message", { exact: true })
        .count(),
      1,
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: pagination beyond an empty inbox page, older history, stable submission ID after failure and one visible sent message.`,
    );
    await context.close();
  }
} catch (error) {
  console.error("Browser errors:", currentErrors);
  if (currentPage) {
    console.error(
      (await currentPage.locator("body").innerText()).slice(0, 3000),
    );
    fs.mkdirSync(".tmp/chat-reliability", { recursive: true });
    await currentPage.screenshot({
      path: ".tmp/chat-reliability/failure.png",
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser.close();
}
