# Along defect remediation — 24 November 2026

This report follows the read-only audit at commit `cdcfb4a8c93762cb3ab8f1c3130642d25e9490f7`. The original audit and its OPEN statuses describe that historical baseline. This document describes the subsequent working-tree changes; it is not a production certification or a rerun of all 136 proposed audit scenarios.

## Scope decisions

- The user confirmed **Android-only for now**. F09 is outside the current release scope; iOS/APNs work is deferred until an iOS release.
- The user requested **external alerts later**. F13 now has local instrumentation and an optional HTTPS alert hook, but external routing, incident ownership and delivery verification remain deferred.
- Amazon/face verification remains excluded as previously requested.

## Finding-by-finding changes

| Finding | Remediation | Status / limits |
| --- | --- | --- |
| F01 | Access JWTs carry a stable server session ID; refresh rotates the secret on that session. Logout revokes the session and its push registrations. Mobile clears credentials only after server acknowledgement, and reports an offline failure for retry. | Implemented. Regression coverage includes pre/post-refresh access, concurrent rotation, refresh-only logout and preservation of a second device. |
| F02 | Direct text and attachments use stable client submission IDs, payload hashes and a unique conversation/sender/ID index. Same-payload retries replay the accepted message; changed payloads return 409. Photo preparation is reused across retries. | Implemented. Older APKs may still omit the ID and need the updated client for the retry guarantee. |
| F03 | Message persistence, conversation timestamp and durable push enqueue share a MongoDB transaction. Unused uploaded copies are removed or queued for cleanup. | Implemented. Injected enqueue failure rolls back the message; retry creates one accepted message and job. Storage upload and MongoDB are separate systems; this is not a distributed storage transaction. |
| F04 | Direct history has bounded cursor pagination and an earlier-messages control. Only returned messages are marked read. | Implemented. API regression covers 250 messages and read semantics. Native scrolling still needs device verification. |
| F05 | Airport connection results open `/conversation?id=...`. | Corrected to the existing conversation route. Cold/warm native navigation still needs device verification. |
| F06 | Admin matching settings are explicitly labelled as draft settings for future recommendation work; saving no longer implies a live ranking change. | Implemented using the audit's supported label/remove option. No new recommendation algorithm introduced. |
| F07 | Signup creates the user, profile and session in one transaction; password hashing stays outside the retried transaction. | Implemented. Injected profile failure leaves no reserved account; a complete retry succeeds. |
| F08 | Support tickets expire 180 days after their last update through cleanup and a TTL index. | Implemented. Boundary regression preserves recent tickets and removes old ones. Actual production deletion was not run. |
| F09 | Android message registration remains supported; iOS registration is rejected consistently. | Out of scope for this Android-only release, per user decision. |
| F10 | Admin health reflects socket initialization and SMTP configuration, and exposes process metrics and recent coarse client-error counts. | Implemented. Configured status does not claim provider reachability or successful delivery. |
| F11 | The segmented chat toggle observes reduced motion and applies its selected position immediately when enabled. | Implemented. Native accessibility preference verification remains a device check. |
| F12 | GitHub Actions runs API tests/typecheck/build, mobile lint/typecheck/web and Android exports, and admin lint/typecheck/build. Test discovery works in Windows and POSIX shells. | Repository workflow added. GitHub execution, required branch checks and deployment gating need repository/hosting configuration; no workflow was triggered here. |
| F13 | API correlation IDs, structured slow/error logs, latency buckets and error counters; coarse authenticated JS diagnostics with seven-day expiry; React fallback/retry screen; throttled optional alert webhook. Privacy policy updated to describe diagnostics. | Local instrumentation implemented. Metrics are process-local, JS reports are best effort, and native fatal-crash capture is not established. External alert routing deliberately deferred. |
| F14 | Document bytes and bounded Office ZIP structure are inspected; obvious active PDF content, macros, traversal and invalid containers are rejected. Legacy `.doc`, `.xls`, `.ppt` are removed from accepted types. | Implemented with a narrower allowlist. Supports PDF, UTF-8 text/CSV and macro-free `.docx`, `.xlsx`, `.pptx`. This is content validation, not antivirus or a full document parser. |
| F15 | Demo mode requires explicit `EXPO_PUBLIC_DEMO_MODE=true`; an absent flag no longer silently chooses fictional data. | Implemented. Missing API configuration fails visibly on the live path. |
| F16 | New bounded `/conversations/inbox` endpoint uses stable cursors and batched summaries, with a global unread count. Mobile loads more pages on demand. The legacy endpoint returns a bounded first-page array. | Implemented. Regression covers pagination, equal timestamps and unread totals. Large-scale latency/capacity has not been measured. |
| F17 | Forgot-password flow uses expiring one-use emailed codes, generic responses, IP/resend/attempt limits and transactional password reset with session revocation. | Implemented. Tests fake email delivery. Hosting SMTP and real inbox delivery still need verification. |

## Verification

All API regressions use isolated local MongoDB databases; browser flows use intercepted fictional fixtures. These checks do not send production mail, push notifications or alert webhooks.

- API typecheck and TypeScript build: passed. Final full regression rerun: **315 passed, 0 failed, 0 skipped**, across 29 test files (`npm test`). The local run took approximately 21 minutes. Raw local output: `.tmp/release-fixes-final-tests.log` (ignored build/test artifact).
- Targeted onboarding, consent and document-container regressions: **27 passed, 0 failed**. The initial full run exposed a standalone MongoDB fixture incompatible with transactional signup and an assertion for the previous policy date; both were corrected.
- Mobile typecheck and Expo lint: passed. Web export and Android Hermes bundle export: passed. An export is not a signed APK or a device installation test.
- Admin typecheck, lint and production build: passed after the security patch described below.
- Intercepted browser checks at **390px and 820px**: password recovery (validation, incorrect code, successful reset, return to sign-in); community picker/join/chat/reply/events/filters/members/status; policies, safety feedback, blocked list/unblock, deletion disclosure and group reporting/blocking: passed with no uncaught page errors. Community checks use reduced motion and wait for loaded cards.
- Direct-chat browser checks at both widths: load a page after an empty inbox page, open a conversation, load older history, simulate a failed send, retry with the same client submission ID and show one sent message: passed. The expected simulated 503 is deliberate.

Reproducible checks: `npm test` in `apps/api`; `npm run typecheck` in each app; `npm run lint` in mobile/admin; API/admin `npm run build`; Expo exports for web and Android. The browser scripts are `tools/release-fixes-browser-qa.mjs`, `tools/chat-reliability-browser-qa.mjs`, `tools/communities-browser-qa.mjs` and `tools/compliance-browser-qa.mjs`, served from a local exported preview. They intercept all API traffic; their fixtures do not verify real provider delivery.

### Dependency watchlist follow-up

The first admin build compiled but exited with a Next.js security advisory. The vendor's [November 2026 security release](https://nextjs.org/blog/november-2026-security-release) identifies **16.4.5** as the patched 16.x version. Next.js and `eslint-config-next` were pinned to **16.4.5**, the lockfile was updated, and the admin checks and production build then passed. The advisory has feature-specific preconditions; no exploit of Along was demonstrated. This patch does not establish that every transitive dependency is vulnerability-free.

## Release handoff

1. Deploy the API before distributing the updated Android client: the client uses the new inbox, recovery and diagnostics endpoints. No deployment or signed APK was produced during this remediation task.
2. Allow MongoDB index initialization to finish before readiness succeeds. The session and message-idempotency paths depend on their indexes. No manual production migration was run.
3. Old access JWTs without a session ID require refresh or sign-in after this API update. Existing refresh sessions can rotate into the new format. Preserve the configured JWT secret during deployment.
4. Verify SMTP recovery delivery and Android push on real devices, including background/killed-app delivery, logout and account reset. Check older-history scrolling, reduced motion and airport-result navigation on a device.
5. Enable required GitHub checks and align Render/Vercel deployment gates with them. Adding the workflow alone does not prevent an independently configured auto-deployment.
6. Configure external monitoring later as agreed. Store an HTTPS `OPERATIONS_ALERT_URL` in hosting settings when an alert receiver and incident owner are selected; never put credentials in the repository.

Remaining baseline watchlists such as dependency advisory verification, restore drills, load testing and Play Console declarations require their own evidence. Successful source fixes and local checks do not establish Google Play approval or production readiness by themselves.
