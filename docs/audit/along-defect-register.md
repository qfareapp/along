# Along pre-launch defect register

Audit date: 24 November 2026 (Asia/Calcutta). Baseline: `cdcfb4a8c93762cb3ab8f1c3130642d25e9490f7`. Read-only source review; no reproductions executed. All new findings remain OPEN. Face verification is out of scope.

**17 findings: 0 P0, 1 P1, 15 P2, 1 P3, 0 P4.** Findings include code defects, incomplete controls and conditional feature gaps; a missing control is not evidence that an exploit occurred. F09 applies before iOS release; Android is the configured primary distribution. No current CVE/exploitability claim is made from the documented Next advisory.

| Defect ID | Module | Defect Description | Severity | Evidence | Business Impact | Recommended Fix | Complexity | Priority | Status |
|---|---|---|---|---|---|---|---|---|---|
| F01 | Authentication | Mobile sign-out leaves the server refresh session usable | P1 | apps/mobile/src/features/Settings.tsx:28; apps/mobile/src/services/api.ts:57; apps/api/src/app.ts:194; apps/api/src/app.ts:210; apps/api/src/auth.ts:81 | A copied refresh token can continue obtaining tokens after mobile sign-out, for the remaining refresh lifetime (nominally 30 days); a copied access token remains valid for up to 15 minutes. This defeats an expected logout containment boundary, so it is a high-priority launch blocker. | Revoke the current server session before clearing local credentials; bind access and refresh tokens to a revocable session ID. Define current-device versus all-device logout and handle offline revocation explicitly. | Medium | Before public launch | OPEN |
| F02 | Private chat | Direct message retries have no idempotency identity | P2 | apps/api/src/chat.ts:457; apps/api/src/models.ts:321; apps/mobile/src/services/chat.ts:79 | A response lost after persistence makes retry indistinguishable from a new send, creating duplicate messages, unread counts and alerts. | Add a stable client submission ID, unique conversation/sender/clientId index, same-payload replay handling and acknowledgement recovery; include attachments. | Medium | Before broad rollout; see launch conditions | OPEN |
| F03 | Private chat | Push enqueue failure can fail an already-persisted message send | P2 | apps/api/src/chat.ts:468; apps/api/src/chat.ts:477; apps/api/src/chat.ts:542; apps/api/src/chat.ts:562 | The sender sees a failed send despite stored content; retry can duplicate the message and push delivery can be missing. | Persist content and a durable outbox atomically or make enqueue repairable by idempotent retry; acknowledge the durable write consistently. | Medium | Before broad rollout; see launch conditions | OPEN |
| F04 | Private chat | Older direct history is inaccessible after the latest 100 messages | P2 | apps/api/src/chat.ts:408; apps/api/src/chat.ts:422; apps/mobile/src/services/chat.ts:69; apps/mobile/src/features/LiveChat.tsx | Older retained conversation content cannot be revisited; unread receipts may imply visibility for messages not fetched. | Add stable backward pagination and explicit read-watermark semantics; preserve new-message polling without losing older loaded pages. | Medium | Before broad rollout; see launch conditions | OPEN |
| F05 | Airport mode | Stay-connected result navigates to chat list instead of conversation | P2 | apps/mobile/src/components/AirportLifecycle.tsx:95; apps/mobile/src/app/(tabs)/chat.tsx:1; apps/mobile/src/app/conversation.tsx:1; apps/mobile/src/features/LiveChat.tsx:223 | Users tapping the connection result do not reach the promised chat. | Use the established conversation route and validate both cold and warm navigation from the result. | Low | Before broad rollout; see launch conditions | OPEN |
| F06 | Admin / Discover | Saved matching controls do not feed recommendation queries | P2 | apps/api/src/admin/router.ts:1045; apps/api/src/discovery.ts:45; apps/admin/src/components/matching.tsx:63 | Operators can change apparently effective matching settings that do not affect member recommendations. | Connect a specified recommendation service to settings with versioned behavior, or label/remove inactive controls until supported. Preserve current consent/privacy filters. | Medium | Before broad rollout; see launch conditions | OPEN |
| F07 | Registration / database | Signup user/profile/session writes are not atomic | P2 | apps/api/src/app.ts:140; apps/api/src/app.ts:150; apps/api/src/auth.ts:25 | A partial database failure can leave a reserved email and incomplete account after signup reported failure; retry conflicts. Login/onboarding may recover some states but does not make registration atomic. | Use a transaction for required registration records or a documented idempotent completion/repair flow; never hash inside a retried database transaction unnecessarily. | Medium | Before broad rollout; see launch conditions | OPEN |
| F08 | Privacy / support | Support-ticket retention promise has no corresponding age-based cleanup | P2 | packages/policies/index.js:26; apps/api/src/admin/models.ts:87; apps/api/src/account-deletion.ts:349; apps/api/src/account-deletion.ts:415 | Any populated support-ticket records may remain past the published retention window. Actual production ticket existence is unknown. | Define separate support/report retention schedules and implement audited age-based deletion/holds, or correct the policy to the intended practice with legal review. | Medium | Before broad rollout; see launch conditions | OPEN |
| F09 | Notifications / iOS | Remote push is implemented for Android only | P2 | apps/mobile/src/services/pushNotifications.native.tsx:10; apps/api/src/push.ts:120; apps/mobile/app.json:11 | An iOS release would lack the requested message notifications. This is an iOS scope blocker, not proof Android push is broken. | Before an iOS release, implement/configure APNs/Expo iOS registration and delivery with matching ownership/privacy checks. Otherwise explicitly scope launch to Android. | Medium | Before iOS release | OPEN |
| F10 | Admin operations | System-health capability labels are hardcoded | P2 | apps/api/src/admin/router.ts:1150; apps/api/src/play-sockets.ts:15; apps/api/src/email.ts:3 | Operational dashboard can mislead administrators during incidents and readiness decisions. | Derive capability/configuration labels from actual initialization state; distinguish configured, healthy, unavailable and unknown without leaking secrets. | Low | Before broad rollout; see launch conditions | OPEN |
| F11 | Accessibility | Chat segmented toggle always animates despite reduced-motion preference | P3 | apps/mobile/src/components/ui.tsx:413; apps/mobile/src/components/ui.tsx:432; apps/mobile/src/app/_layout.tsx:24 | Motion-sensitive users still get this animation; it is a localized accessibility inconsistency. | Share reduced-motion state or honor AccessibilityInfo and set the highlight immediately when enabled. | Low | Before wider rollout | OPEN |
| F12 | Release engineering | No repository CI workflow enforces release quality gates | P2 | package.json:6; render.yaml:12; apps/admin/vercel.json:4; .github absent | A commit can reach deployment without regression gates; previous successful local checks are not enforcement. | Add a gated pipeline for appropriate lint/typechecks/unit/integration/build checks and required branch review; use staging before production. | Medium | Before broad rollout; see launch conditions | OPEN |
| F13 | Observability | No integrated application crash/error/latency alerting was found | P2 | apps/api/src/app.ts:617; apps/api/src/index.ts:99; apps/api/src/admin/router.ts:1150; apps/mobile/src/app/_layout.tsx:19; package manifests | Crashes, failed queues and production regressions may remain undetected or hard to diagnose. | Add privacy-filtered structured logs/correlation IDs, crash monitoring, queue/error/latency alerts and tested incident ownership. | Medium | Before broad rollout; see launch conditions | OPEN |
| F14 | Upload security | Documents trust declared MIME and extension without content validation | P2 | apps/api/src/chat.ts:206; apps/api/src/chat.ts:503; apps/api/src/chat.ts:535; apps/api/src/chat-storage.ts:28 | A matched sender can disguise unsafe content as an allowed document. This is a content validation gap, not a demonstrated server code-execution exploit. | Validate actual content/container type, enforce safe download behavior, and decide on quarantine/scanning or a narrower allowed document set. | Medium | Before broad rollout; see launch conditions | OPEN |
| F15 | Mobile configuration | Missing demo flag silently selects mock application paths | P2 | apps/mobile/src/services/api.ts:6; apps/mobile/src/features/Chat.tsx:36; apps/mobile/eas.json | A misconfigured release can show fictional interactions rather than connect to member services without a fail-fast configuration error. | Default production to live/fail-closed or enforce explicit mode validation in release tooling; keep demonstrations clearly labeled. | Low | Before broad rollout; see launch conditions | OPEN |
| F16 | Chat performance | Conversation list is unpaginated and performs per-thread queries | P2 | apps/api/src/chat.ts:332; apps/api/src/chat.ts:335; apps/api/src/chat.ts:357; apps/mobile/src/services/chat.ts:53 | Work and response size grow with every user's relationship count; this is a concrete unbounded query pattern, not measured evidence of a current outage. | Paginate inboxes, batch last/unread retrieval or maintain validated summary fields, cap fan-out and measure with representative histories. | Medium | Before broad rollout; see launch conditions | OPEN |
| F17 | Account recovery | Member forgot-password/reset flow is absent | P2 | apps/api/src/app.ts:140; apps/api/src/onboarding.ts:626; apps/mobile/src/features/Auth.tsx:49; apps/api/src/admin/router.ts:241 | A member who forgets a password cannot self-serve account recovery; contact OTP requires an authenticated account and is not a reset mechanism. | Implement non-enumerating expiring one-use reset credentials, abuse limits and post-reset session revocation, or approve a documented secure manual process before launch. | Medium | Before broad rollout; see launch conditions | OPEN |

## Classification and release implications

P0: critical confirmed unsafe behavior; none established in this static review. P1: high-impact failure of a core security boundary; F01 is a public-launch blocker. P2: medium functional, reliability, scalability, privacy or missing control issue. P3: localized accessibility issue. P4: optional enhancement. Estimates are relative engineering complexity, not delivery promises.

F12/F13 are demonstrably absent repository integrations; external monitoring or external CI may exist and is UNABLE TO VERIFY. F17 needs an approved member-recovery requirement/manual alternative. F08 concerns support-ticket data if populated; this audit did not query the database. See the main report for additional risks that are not confirmed defects: backup configuration, current dependencies, actual production origins/signing, service sizing, demo airport state and store/legal approvals.

### F01 — Mobile sign-out leaves the server refresh session usable

- **Module / category:** Authentication / security.
- **Assessment:** NOT OK. **Severity:** P1. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Sign-out removes local access/refresh credentials and attempts push-device cleanup, but never calls the server logout endpoint. That endpoint itself deletes only a refresh record; access JWTs have no individual session identifier and remain valid until expiry unless the account sessionVersion changes.
- **Expected behavior:** Revoke the current server session before clearing local credentials; bind access and refresh tokens to a revocable session ID. Define current-device versus all-device logout and handle offline revocation explicitly.
- **Impact and severity rationale:** A copied refresh token can continue obtaining tokens after mobile sign-out, for the remaining refresh lifetime (nominally 30 days); a copied access token remains valid for up to 15 minutes. This defeats an expected logout containment boundary, so it is a high-priority launch blocker.
- **Evidence / component:** apps/mobile/src/features/Settings.tsx:28; apps/mobile/src/services/api.ts:57; apps/api/src/app.ts:194; apps/api/src/app.ts:210; apps/api/src/auth.ts:81 — Settings.signout / clearSession / auth logout.
- **Recommended correction:** Revoke the current server session before clearing local credentials; bind access and refresh tokens to a revocable session ID. Define current-device versus all-device logout and handle offline revocation explicitly.
- **Required validation:** AUTH-04; SEC-01. NOT EXECUTED.
- **Reference:** OWASP API2:2023 Broken Authentication; MASVS-AUTH.

### F02 — Direct message retries have no idempotency identity

- **Module / category:** Private chat / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** The direct-text schema accepts only text and calls Message.create for every request. No direct-message clientId/index exists; group/community messages do have stable client IDs.
- **Expected behavior:** Add a stable client submission ID, unique conversation/sender/clientId index, same-payload replay handling and acknowledgement recovery; include attachments.
- **Impact and severity rationale:** A response lost after persistence makes retry indistinguishable from a new send, creating duplicate messages, unread counts and alerts.
- **Evidence / component:** apps/api/src/chat.ts:457; apps/api/src/models.ts:321; apps/mobile/src/services/chat.ts:79 — chatRouter POST /:id/messages / sendChatMessage.
- **Recommended correction:** Add a stable client submission ID, unique conversation/sender/clientId index, same-payload replay handling and acknowledgement recovery; include attachments.
- **Required validation:** CHAT-03; REC-01. NOT EXECUTED.
- **Reference:** OWASP API6:2023 Sensitive Business Flows.

### F03 — Push enqueue failure can fail an already-persisted message send

- **Module / category:** Private chat / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Message persistence and conversation update precede awaited enqueuePush without a shared transaction/outbox. An enqueue database error propagates after the content already exists.
- **Expected behavior:** Persist content and a durable outbox atomically or make enqueue repairable by idempotent retry; acknowledge the durable write consistently.
- **Impact and severity rationale:** The sender sees a failed send despite stored content; retry can duplicate the message and push delivery can be missing.
- **Evidence / component:** apps/api/src/chat.ts:468; apps/api/src/chat.ts:477; apps/api/src/chat.ts:542; apps/api/src/chat.ts:562 — chatRouter message and attachment writes.
- **Recommended correction:** Persist content and a durable outbox atomically or make enqueue repairable by idempotent retry; acknowledge the durable write consistently.
- **Required validation:** CHAT-03; REC-01. NOT EXECUTED.
- **Reference:** OWASP ASVS transaction integrity.

### F04 — Older direct history is inaccessible after the latest 100 messages

- **Module / category:** Private chat / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** History returns descending latest 100 with optional after only; no before cursor/nextBefore is returned. The live thread fetches the same endpoint without an older-history mechanism. Reading also marks all unread messages read, beyond the returned window.
- **Expected behavior:** Add stable backward pagination and explicit read-watermark semantics; preserve new-message polling without losing older loaded pages.
- **Impact and severity rationale:** Older retained conversation content cannot be revisited; unread receipts may imply visibility for messages not fetched.
- **Evidence / component:** apps/api/src/chat.ts:408; apps/api/src/chat.ts:422; apps/mobile/src/services/chat.ts:69; apps/mobile/src/features/LiveChat.tsx — chatRouter GET /:id / useThread.
- **Recommended correction:** Add stable backward pagination and explicit read-watermark semantics; preserve new-message polling without losing older loaded pages.
- **Required validation:** CHAT-02; CHAT-04. NOT EXECUTED.
- **Reference:** API data completeness.

### F05 — Stay-connected result navigates to chat list instead of conversation

- **Module / category:** Airport mode / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Low.
- **Observed source:** Open-chat action pushes /chat?id=..., while /chat renders ChatList and the conversation route is /conversation?id=.... ChatList reads view but does not open the supplied id.
- **Expected behavior:** Use the established conversation route and validate both cold and warm navigation from the result.
- **Impact and severity rationale:** Users tapping the connection result do not reach the promised chat.
- **Evidence / component:** apps/mobile/src/components/AirportLifecycle.tsx:95; apps/mobile/src/app/(tabs)/chat.tsx:1; apps/mobile/src/app/conversation.tsx:1; apps/mobile/src/features/LiveChat.tsx:223 — AirportLifecycle.acknowledge.
- **Recommended correction:** Use the established conversation route and validate both cold and warm navigation from the result.
- **Required validation:** AIR-05; UI-01. NOT EXECUTED.
- **Reference:** Route contract consistency.

### F06 — Saved matching controls do not feed recommendation queries

- **Module / category:** Admin / Discover / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Admin persists versioned romantic/activity/location/lifestyle weights, minimum score, frequency and expiry in PlatformSetting. Repository references to that matching setting are confined to admin read/write code; Discover uses preferences, eligibility and overlap without reading it.
- **Expected behavior:** Connect a specified recommendation service to settings with versioned behavior, or label/remove inactive controls until supported. Preserve current consent/privacy filters.
- **Impact and severity rationale:** Operators can change apparently effective matching settings that do not affect member recommendations.
- **Evidence / component:** apps/api/src/admin/router.ts:1045; apps/api/src/discovery.ts:45; apps/admin/src/components/matching.tsx:63 — adminRouter matching / compatibleProfiles.
- **Recommended correction:** Connect a specified recommendation service to settings with versioned behavior, or label/remove inactive controls until supported. Preserve current consent/privacy filters.
- **Required validation:** DISC-04; ADMIN-04. NOT EXECUTED.
- **Reference:** Configuration correctness.

### F07 — Signup user/profile/session writes are not atomic

- **Module / category:** Registration / database / functional / integration / reliability.
- **Assessment:** PARTIALLY OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** User.create, Profile.create and tokens/RefreshSession.create execute sequentially without a shared transaction or compensating repair.
- **Expected behavior:** Use a transaction for required registration records or a documented idempotent completion/repair flow; never hash inside a retried database transaction unnecessarily.
- **Impact and severity rationale:** A partial database failure can leave a reserved email and incomplete account after signup reported failure; retry conflicts. Login/onboarding may recover some states but does not make registration atomic.
- **Evidence / component:** apps/api/src/app.ts:140; apps/api/src/app.ts:150; apps/api/src/auth.ts:25 — createApp registration / tokens.
- **Recommended correction:** Use a transaction for required registration records or a documented idempotent completion/repair flow; never hash inside a retried database transaction unnecessarily.
- **Required validation:** AUTH-01; DB-03. NOT EXECUTED.
- **Reference:** Database transaction integrity.

### F08 — Support-ticket retention promise has no corresponding age-based cleanup

- **Module / category:** Privacy / support / privacy.
- **Assessment:** PARTIALLY OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Privacy copy states support/feedback is retained up to 180 days after last update. SupportTicket has timestamps but no TTL; the located deletion path removes tickets on account deletion, not at 180 days. General reports without a target do have an expiry.
- **Expected behavior:** Define separate support/report retention schedules and implement audited age-based deletion/holds, or correct the policy to the intended practice with legal review.
- **Impact and severity rationale:** Any populated support-ticket records may remain past the published retention window. Actual production ticket existence is unknown.
- **Evidence / component:** packages/policies/index.js:26; apps/api/src/admin/models.ts:87; apps/api/src/account-deletion.ts:349; apps/api/src/account-deletion.ts:415 — SupportTicket schema / cleanupDeletedAccounts.
- **Recommended correction:** Define separate support/report retention schedules and implement audited age-based deletion/holds, or correct the policy to the intended practice with legal review.
- **Required validation:** PRIV-03; DB-05. NOT EXECUTED.
- **Reference:** Privacy retention/data minimization; legal applicability unverified.

### F09 — Remote push is implemented for Android only

- **Module / category:** Notifications / iOS / functional / integration / reliability.
- **Assessment:** NOT IMPLEMENTED. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** The native implementation is loaded only on Android; registration accepts platform android only. iOS returns no notification implementation.
- **Expected behavior:** Before an iOS release, implement/configure APNs/Expo iOS registration and delivery with matching ownership/privacy checks. Otherwise explicitly scope launch to Android.
- **Impact and severity rationale:** An iOS release would lack the requested message notifications. This is an iOS scope blocker, not proof Android push is broken.
- **Evidence / component:** apps/mobile/src/services/pushNotifications.native.tsx:10; apps/api/src/push.ts:120; apps/mobile/app.json:11 — PushNotifications native gate / pushDevicesRouter.
- **Recommended correction:** Before an iOS release, implement/configure APNs/Expo iOS registration and delivery with matching ownership/privacy checks. Otherwise explicitly scope launch to Android.
- **Required validation:** NOTIF-04; COMP-02. NOT EXECUTED.
- **Reference:** Platform feature parity.

### F10 — System-health capability labels are hardcoded

- **Module / category:** Admin operations / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Low.
- **Observed source:** Health response always reports socketService 'not implemented' and emailDelivery 'not configured', despite implemented Socket.IO and configurable SMTP.
- **Expected behavior:** Derive capability/configuration labels from actual initialization state; distinguish configured, healthy, unavailable and unknown without leaking secrets.
- **Impact and severity rationale:** Operational dashboard can mislead administrators during incidents and readiness decisions.
- **Evidence / component:** apps/api/src/admin/router.ts:1150; apps/api/src/play-sockets.ts:15; apps/api/src/email.ts:3 — adminRouter GET /system-health.
- **Recommended correction:** Derive capability/configuration labels from actual initialization state; distinguish configured, healthy, unavailable and unknown without leaking secrets.
- **Required validation:** ADMIN-05; REC-04. NOT EXECUTED.
- **Reference:** Operational observability.

### F11 — Chat segmented toggle always animates despite reduced-motion preference

- **Module / category:** Accessibility / functional / integration / reliability.
- **Assessment:** NOT OK. **Severity:** P3. **Status:** OPEN. **Complexity:** Low.
- **Observed source:** SegmentedToggle always starts Animated.spring and does not read AccessibilityInfo/reduced-motion state. Root navigation and discovery separately support reduced motion.
- **Expected behavior:** Share reduced-motion state or honor AccessibilityInfo and set the highlight immediately when enabled.
- **Impact and severity rationale:** Motion-sensitive users still get this animation; it is a localized accessibility inconsistency.
- **Evidence / component:** apps/mobile/src/components/ui.tsx:413; apps/mobile/src/components/ui.tsx:432; apps/mobile/src/app/_layout.tsx:24 — SegmentedToggle effect.
- **Recommended correction:** Share reduced-motion state or honor AccessibilityInfo and set the highlight immediately when enabled.
- **Required validation:** UI-02. NOT EXECUTED.
- **Reference:** WCAG motion preference consideration; no conformance certification.

### F12 — No repository CI workflow enforces release quality gates

- **Module / category:** Release engineering / functional / integration / reliability.
- **Assessment:** NOT IMPLEMENTED. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Quality commands exist, but no .github workflows or equivalent repository pipeline was found. Render/Vercel build commands do not run the API test suite or mobile lint.
- **Expected behavior:** Add a gated pipeline for appropriate lint/typechecks/unit/integration/build checks and required branch review; use staging before production.
- **Impact and severity rationale:** A commit can reach deployment without regression gates; previous successful local checks are not enforcement.
- **Evidence / component:** package.json:6; render.yaml:12; apps/admin/vercel.json:4; .github absent — Root scripts / deployment configuration.
- **Recommended correction:** Add a gated pipeline for appropriate lint/typechecks/unit/integration/build checks and required branch review; use staging before production.
- **Required validation:** API-04; REC-05. NOT EXECUTED.
- **Reference:** OWASP secure software supply chain.

### F13 — No integrated application crash/error/latency alerting was found

- **Module / category:** Observability / functional / integration / reliability.
- **Assessment:** NOT IMPLEMENTED. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Available health checks, console errors and admin audit records do not provide demonstrated crash capture, per-request latency metrics/tracing or user-impact alerting; no integration/dependency found. External platform monitoring is unknown.
- **Expected behavior:** Add privacy-filtered structured logs/correlation IDs, crash monitoring, queue/error/latency alerts and tested incident ownership.
- **Impact and severity rationale:** Crashes, failed queues and production regressions may remain undetected or hard to diagnose.
- **Evidence / component:** apps/api/src/app.ts:617; apps/api/src/index.ts:99; apps/api/src/admin/router.ts:1150; apps/mobile/src/app/_layout.tsx:19; package manifests — Error middleware / RootLayout.
- **Recommended correction:** Add privacy-filtered structured logs/correlation IDs, crash monitoring, queue/error/latency alerts and tested incident ownership.
- **Required validation:** REC-04; PERF-01. NOT EXECUTED.
- **Reference:** MASVS-RESILIENCE / operational monitoring.

### F14 — Documents trust declared MIME and extension without content validation

- **Module / category:** Upload security / security.
- **Assessment:** PARTIALLY OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Photos are decoded/re-encoded, but non-image documents pass a MIME/extension allowlist then store original bytes. No signature parsing, malware quarantine or scanner verdict was found.
- **Expected behavior:** Validate actual content/container type, enforce safe download behavior, and decide on quarantine/scanning or a narrower allowed document set.
- **Impact and severity rationale:** A matched sender can disguise unsafe content as an allowed document. This is a content validation gap, not a demonstrated server code-execution exploit.
- **Evidence / component:** apps/api/src/chat.ts:206; apps/api/src/chat.ts:503; apps/api/src/chat.ts:535; apps/api/src/chat-storage.ts:28 — chatRouter attachment upload.
- **Recommended correction:** Validate actual content/container type, enforce safe download behavior, and decide on quarantine/scanning or a narrower allowed document set.
- **Required validation:** SEC-03; CHAT-05. NOT EXECUTED.
- **Reference:** OWASP File Upload Cheat Sheet.

### F15 — Missing demo flag silently selects mock application paths

- **Module / category:** Mobile configuration / functional / integration / reliability.
- **Assessment:** PARTIALLY OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Low.
- **Observed source:** demoMode is true unless EXPO_PUBLIC_DEMO_MODE equals the string false. Both committed EAS profiles explicitly set false, so those profiles are protected; other release/export configuration can accidentally select preview data.
- **Expected behavior:** Default production to live/fail-closed or enforce explicit mode validation in release tooling; keep demonstrations clearly labeled.
- **Impact and severity rationale:** A misconfigured release can show fictional interactions rather than connect to member services without a fail-fast configuration error.
- **Evidence / component:** apps/mobile/src/services/api.ts:6; apps/mobile/src/features/Chat.tsx:36; apps/mobile/eas.json — demoMode / ChatList.
- **Recommended correction:** Default production to live/fail-closed or enforce explicit mode validation in release tooling; keep demonstrations clearly labeled.
- **Required validation:** API-03; COMP-04. NOT EXECUTED.
- **Reference:** Release configuration integrity.

### F16 — Conversation list is unpaginated and performs per-thread queries

- **Module / category:** Chat performance / performance.
- **Assessment:** PARTIALLY OK. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** All active matches and their conversations are loaded; Promise.all performs last-message lookup plus unread count per conversation. It repeats on the 10-second client poll, plus airport grant lookups.
- **Expected behavior:** Paginate inboxes, batch last/unread retrieval or maintain validated summary fields, cap fan-out and measure with representative histories.
- **Impact and severity rationale:** Work and response size grow with every user's relationship count; this is a concrete unbounded query pattern, not measured evidence of a current outage.
- **Evidence / component:** apps/api/src/chat.ts:332; apps/api/src/chat.ts:335; apps/api/src/chat.ts:357; apps/mobile/src/services/chat.ts:53 — chatRouter GET / / useConversations.
- **Recommended correction:** Paginate inboxes, batch last/unread retrieval or maintain validated summary fields, cap fan-out and measure with representative histories.
- **Required validation:** PERF-02; LOAD-01. NOT EXECUTED.
- **Reference:** OWASP API4:2023 Resource Consumption.

### F17 — Member forgot-password/reset flow is absent

- **Module / category:** Account recovery / functional / integration / reliability.
- **Assessment:** NOT IMPLEMENTED. **Severity:** P2. **Status:** OPEN. **Complexity:** Medium.
- **Observed source:** Member auth provides register/login/refresh/logout and authenticated contact verification; no member reset request/consume endpoint or recovery screen was found. Admin offline-code recovery is a separate flow.
- **Expected behavior:** Implement non-enumerating expiring one-use reset credentials, abuse limits and post-reset session revocation, or approve a documented secure manual process before launch.
- **Impact and severity rationale:** A member who forgets a password cannot self-serve account recovery; contact OTP requires an authenticated account and is not a reset mechanism.
- **Evidence / component:** apps/api/src/app.ts:140; apps/api/src/onboarding.ts:626; apps/mobile/src/features/Auth.tsx:49; apps/api/src/admin/router.ts:241 — Member auth routes / Auth screen.
- **Recommended correction:** Implement non-enumerating expiring one-use reset credentials, abuse limits and post-reset session revocation, or approve a documented secure manual process before launch.
- **Required validation:** AUTH-03; SEC-02. NOT EXECUTED.
- **Reference:** OWASP Forgot Password Cheat Sheet.

