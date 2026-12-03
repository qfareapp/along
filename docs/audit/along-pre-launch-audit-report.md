# Along complete pre-launch static audit and test readiness report

**Audit date:** 24 November 2026, Asia/Calcutta. **Repository:** D:/Along. **Source baseline:** `cdcfb4a8c93762cb3ab8f1c3130642d25e9490f7`, main, committed 24 November 2026 at11:02:46+05:30. Working tree was clean at inspection start.

**Operating boundary:** read-only repository/source/configuration/test/history inspection, plus creation of these report documents only. No application/server/scripts, automated tests, lint/typechecks, builds, API requests, database queries/migrations, security scanners, load generators, cloud changes, installs, commits, pushes or deployments were executed for this audit. Shell file reads, searches and Git read-only inspection do not establish runtime correctness. No external policy/advisory database was contacted.

**Deliverables:** [test-case register](along-test-case-register.md), [defect register](along-defect-register.md), [launch summary](along-launch-readiness-summary.md). This report includes the assessment ledger, API inventory and inspected-file manifest.

## Section 1 — Executive summary

**Recommendation: NO-GO for public production launch at this baseline.** F01 is a confirmed high-priority session-lifecycle gap: the mobile sign-out path clears local credentials without revoking the server refresh session. A copied refresh token remains usable after sign-out. Even the server logout route does not independently invalidate an already-issued access JWT. The intended session boundary must be defined, implemented and validated before a public release. No P0 was established; this is not proof that no P0 exists.

The app has substantial real implementation: authenticated adult onboarding, owner-scoped profiles, Discover, mutual matches, private messages and media, Plans and groups, Social Moments, Communities, an Event Hub and event chats, Vibe Check, This or That, airport proximity sessions, notifications, safety controls and an admin panel. They are not merely navigation placeholders. Strong elements include explicit server ownership checks, scoped room authorization, unique pair/membership indexes, transactional seat reservation, private media delivery, backend Moment expiry, durable deletion/push retry queues and shared public safety/policy pages.

The main weaknesses are direct chat reliability/history, a disconnected admin matching configuration, incomplete member account recovery, release quality/monitoring gaps and unproven production operations. iOS remote push is absent; Android is the configured primary notification/distribution target. Current dependency vulnerability disposition, live deployment configuration, backup restoration, device behavior and store/legal readiness remain unverified. The documented Next.js advisory is unresolved evidence to investigate, not an identified CVE or demonstrated exploit in this audit.

**17 findings:** 0 P0, 1 P1, 15 P2, 1 P3. **136 future test scenarios:**  all NOT EXECUTED. **Static checklist:** 60 items;22 OK,6 NOT OK,10 partial,4 not implemented,13 require execution,5 unable to verify. **Evidence-earned score 53.75/100; assessment coverage 70%.** These are explicit checklist statistics, not measured performance/test coverage or a certification.

Internal alpha may proceed later in an isolated environment using consenting disposable testers and disclosed known issues. Closed beta requires correction/validation of the session boundary and adequate monitoring/safety operations. Public production requires all mandatory runtime, security, recovery, device, operational and store evidence; source inspection alone cannot grant GO.

## Section 2 — Audit scope and methodology

### Inventory and architecture

- `apps/mobile`: Expo58 / React Native0.88.1 / React19.3 / TypeScript / Expo Router; TanStack Query and Zustand; platform-specific secure token storage, foreground location and Android Expo notifications. Source references show live/demo branches. EAS preview APK and store AAB profiles exist.
- `apps/api`: Node22 declared at repository level; Express5, TypeScript, Mongoose/MongoDB, JWT/bcrypt, Zod, Socket.IO, Sharp/Cloudinary and SMTP. Modules combine router/controller logic and services, with data models and isolated test files.
- `apps/admin`: Next.js16.4.3 resolved in lockfile, React19.2, TypeScript and TanStack Query. Same-origin server proxy forwards to Express; backend owns admin sessions/RBAC/CSRF/audit. Vercel config lives under this app.
- `packages`: shared policies and plan-details logic plus shared type references in deployment documentation. This audit inspected shared policy content and package metadata; not every shared implementation branch was traced.
- MongoDB models cover accounts/profile/photos/swipes, activities/interests/saves, matches/conversations/messages, refresh sessions, blocks/reports, onboarding events, Social, games, Vibe Checks, airport sessions/connections/notices, community membership/chat/reactions/notices, plan groups, push queues, deletion queues and administration.
- Render Blueprint and EAS/Vercel configuration exist. No repository `.github` pipeline was found. Four npm lockfiles use format3. No independent coverage artifact or current operational dashboard was used.

Architecture separation is useful at app boundaries; large route/UI files still mix validation, access, persistence, serialization and orchestration. `app.ts`, `activities.ts`, `social.ts`, `admin/router.ts` and community/mobile feature files are high-change coupling areas. Shared gates/services reduce duplication; direct versus community/group chat currently differ in retry/history semantics. Dynamic imports bridge chat/airport and community/push dependencies. A dedicated circular-dependency/dead-code analysis was not executed, so absence of cycles/unused code is UNABLE TO VERIFY. No generic TODO/placeholder search is accepted as feature completion evidence.

### Inspection depth and exclusions

19 modules identified and assessed. 133 files are in the inspected-file manifest; depth varies from whole-file reads to relevant excerpts, declaration/test-title/assertion scans, dependency metadata or historical-log tails. File count is not line/branch coverage. Screen/navigation trees and API registrations were inventoried; every visual state, each handler branch and every test assertion were not independently proven. Items needing runtime/UI/infrastructure evidence remain explicitly unknown.

The user-supplied attachment is treated as audit requirements, not as evidence that expected modules are implemented and not as authorization to execute code. All face-verification/Amazon/biometric functionality is **OUT OF SCOPE**, including its endpoints and tests. Ordinary adult eligibility, consent, authentication, privacy and safety remain in scope. Excluded verification records may appear in shared-model cleanup; that is not a biometric assessment. No gate was removed or bypassed.

Private environment files and credentials were not printed. `google-services.json` is tracked, but Firebase client configuration is not by itself a privileged service-account key; no secret-exposure defect is asserted merely from that filename. Full Git history secrets review and artifact extraction were not performed. Actual environment values, provider credentials, Atlas configuration and cloud consoles are UNABLE TO VERIFY.

### Status rules

- **OK — STATICALLY VERIFIED:** source structurally supports the stated narrow property; no runtime pass implied.
- **PASS — EXISTING TEST EVIDENCE:** dated relevant result exists; applies only to that historical run.
- **NOT OK / PARTIALLY OK / NOT IMPLEMENTED:** confirmed code issue, incomplete behavior/control or absent feature within stated scope.
- **REQUIRES EXECUTION:** runtime test needed; no new executions performed.
- **UNABLE TO VERIFY:** necessary infrastructure/configuration/evidence unavailable.
- **NOT APPLICABLE / OUT OF SCOPE:** excluded from scoring. Phone/SMS OTP is not an implemented member-auth channel, payments/ads are not an active tested product flow, and optional typing/message deletion/direct-chat mute are not assumed mandatory release promises.

### Existing evidence and its limits

| Evidence ID | Date/source | Observed result | What it supports | Limits |
|---|---|---|---|---|
| H01 |19 Nov 2026, `.tmp/compliance-tests.log`, last write17:16:53+05:30 |132 tests,130 pass,2 fail |Historical consolidated compliance regression run; partial success |Failures: blocking test returned500 instead of204; group report fixture hit429 instead of201. Not a current all-pass result. |
| H02 |19 Nov 2026, `.tmp/compliance-chat-tests.log`, last write17:17:05+05:30 |10/10 pass,0 fail |**PASS — EXISTING TEST EVIDENCE** for that direct chat regression suite |Narrow historical isolated data; does not test current logout, retries/older history or today's deployment. |
| H03 |19 Nov 2026, `.tmp/compliance-group-tests.log`, last write17:18:16+05:30 |21/21 pass,0 fail |**PASS — EXISTING TEST EVIDENCE** for that group suite |Does not turn H01 into one clean consolidated run. |
| H04 |20 Nov 2026, `.tmp/airport-controls-tests.log`, last write11:07:27+05:30 |30/30 pass,0 fail |**PASS — EXISTING TEST EVIDENCE** for airport controls/API regression at that time |No proof of141 current DB records/enabled airports/device GPS or latest result navigation. |
| H05 |`docs/google-play-implementation.md`, implementation history19 Nov 2026 |Documents132 cases passed across corrected suite runs and prior exports/browser checks |Explains earlier fixture failures: standalone DB transaction mismatch and shared group limiter; consistent with H02/H03 and current replica-set chat fixture |Written historical implementation report, not raw current execution; no new compliance claim. |
| H06 |`docs/along-communities.md:113`, committed24 Nov 2026 |Documents91 and34 regression runs, final24 run, API/admin/mobile checks, browser390/820 and exports |Reported implementation validation of Communities on that date |Overlapping runs must not be added as unique total; fake providers/intercepted browser fixtures; no native APK/live deployment/device performance proof. Raw TAP for these runs not located in inspected log set. |
| H07 |Prior turn in this conversation,24 Nov 2026, same commit |Mobile typecheck/lint exited0 before Git commit/push |Recent narrow static tooling check |Not rerun for this audit; not E2E/native runtime evidence. |
| H08 |`docs/google-play-readiness.md`,19 Nov 2026 |Build6 native manifest/alignment and prior source review recorded |Historical artifact-specific evidence only |Build6 predates current source. The document's original missing-policy/deletion findings were subsequently addressed in source; do not repeat them as current absences. |

Raw log timestamps are filesystem metadata, not cryptographic provenance or proof of current-commit association. No report claims all 285 located literal `test(...)` declarations passed; some declarations/loops create multiple runtime cases and some shared files contain excluded verification cases.

## Section 3 — Module-wise assessment

Source filenames below are under `apps/api/src` unless a mobile/admin/shared path is indicated. Assessment is structural; device/live-provider success is not implied.

| Module | Implementation Status | Assessment Status | Severity | Main Findings | Evidence |
|---|---|---|---|---|---|
| Authentication | Implemented; member recovery absent | NOT OK | P1 | Strong token checks and OTP; mobile logout fails to revoke refresh session. | app.ts; auth.ts; onboarding.ts; Auth.tsx; F01/F07/F17 |
| Profiles and onboarding | Implemented | PARTIALLY OK | P2 | Owner-scoped edits, adult/consent/completion gates, photos and deletion; signup not atomic. | onboarding.ts; validation.ts; photos.ts; F07 |
| Discover | Implemented | PARTIALLY OK | P2 | Eligibility/preferences/blocks implemented; materializes eligible IDs; saved admin weights unused. | discovery.ts; DiscoveryCard.tsx; F06 |
| Likes and matching | Implemented | OK — STATICALLY VERIFIED | — | Unique swipe/pair/conversation indexes; inactive match not revived; concurrency still needs execution. | models.ts; chat.ts ensureMatch; discovery.ts |
| Private messaging | Implemented; limited history | NOT OK | P2 | Pair authorization and private attachments; no retry ID, older paging or atomic enqueue. | chat.ts; services/chat.ts; F02/F03/F04/F14/F16 |
| Explore Plans | Implemented | OK — STATICALLY VERIFIED | — | Owner mutations, category/audience filters, approval and atomic seat reservation. | activities.ts; app.ts; notifications.ts; activities.test.ts |
| Social Moments/status | Implemented | OK — STATICALLY VERIFIED | — | Backend audience and 24h expiry; owner-only archive; group picker retains status flow. | social.ts; social-models.ts; Social.tsx; social.test.ts |
| Community membership | Implemented | OK — STATICALLY VERIFIED | — | Idempotent seed, unique membership/counter transactions and scoped roles. | community-service.ts; community-models.ts; communities.test.ts |
| Community group chat | Implemented | OK — STATICALLY VERIFIED | — | Idempotent sends, sequence paging, joined boundary, replies/reactions/pins and blocks. | community-service.ts; communities.ts; community-sockets.ts |
| Community Event Hub | Implemented | PARTIALLY OK | P2 risk | Reuses ActivityPost; paginated views and per-organizer limit; offset/sort performance unmeasured. | communities.ts:739; app.ts:352 |
| Event-specific chat | Implemented | OK — STATICALLY VERIFIED | — | Approved attendees only; removed access rechecked; main-group leave preserves attendance. | community-plans.ts; plan-group-service.ts; plan-groups.ts |
| Vibe Check | Implemented | OK — STATICALLY VERIFIED | — | Server math, revision/one attempt, owner approval or explicit saved autoMatch opt-in. | vibe-checks.ts; vibe-check-models.ts; vibe-checks.test.ts |
| Along Play / This or That | Implemented | OK — STATICALLY VERIFIED | — | Server state/score, snapshots, immutable answers, optimistic concurrency and room authorization. | play.ts; play-models.ts; play-sockets.ts; play.test.ts |
| Airport / Layover | Implemented | PARTIALLY OK | P2 | 141 unique dataset rows; explicit GPS consent, lease and mutual decisions; wrong result chat route. | airports.ts; airport-models.ts; AirportLifecycle.tsx; F05 |
| Notifications | Implemented on Android; absent on iOS | PARTIALLY OK | P2 | Private phone payloads, durable queue/receipts/mutes; live FCM not verified; iOS excluded by code. | push.ts; pushNotifications.native.tsx; F09 |
| Blocking/reporting/moderation | Implemented | OK — STATICALLY VERIFIED | — | Both-direction blocks, scoped evidence and critical child-safety intake; staffing not verified. | safety.ts; admin/security.ts; communities.ts |
| Admin panel | Implemented; some inactive controls | PARTIALLY OK | P2 | Separate cookies/RBAC/CSRF/audit; matching controls disconnected; hardcoded health labels. | admin/router.ts; admin/security.ts; F06/F10 |
| Privacy/policies/deletion | Implemented; operations unproven | PARTIALLY OK | P2 | Policy pages and durable account deletion; support retention mismatch and operator/legal review open. | public-policies.ts; account-deletion.ts; policies/index.js; F08 |
| Release/operations | Configuration present; quality controls incomplete | PARTIALLY OK | P2 | No repo CI/crash integration; free-hosted background jobs; release/backup/store evidence unavailable. | render.yaml; eas.json; package.json; F12/F13 |

Frontend/backend/data availability: each of these19 modules has a source implementation in its relevant layer, except operations controls described as missing and iOS notification parity. API-backed member features use Mongoose collections; admin operates on the same backend models. Root service files and route registrations establish backend presence. Mobile `src/app` routes and features establish frontend presence. Existing tests are mapped in Appendix C; no screen's visual correctness is certified from file presence alone.

## Section 4 — Testing category summary

Counts refer only to the 60-item ledger in Appendix A. “Not OK” below includes required NOT IMPLEMENTED items; the totals separately retain their distinctions. Additional defects may map to the same ledger item.

| Testing Category | OK | Not OK | Partial | Requires Execution | Unable to Verify | Overall Assessment |
|---|---:|---:|---:|---:|---:|---|
| Functional correctness | 4 | 2 | 0 | 0 | 0 | Mixed; see ledger |
| Security | 4 | 1 | 1 | 0 | 0 | NOT OK: F01 |
| Database integrity | 3 | 0 | 1 | 1 | 1 | Mixed; see ledger |
| Performance and scalability | 0 | 0 | 3 | 3 | 0 | REQUIRES EXECUTION |
| API and integration quality | 3 | 2 | 0 | 1 | 0 | Mixed; see ledger |
| Privacy and user safety | 3 | 0 | 2 | 0 | 1 | Mixed; see ledger |
| UI/UX and accessibility | 2 | 1 | 0 | 3 | 0 | Mixed; see ledger |
| Compatibility | 1 | 1 | 1 | 3 | 0 | Mixed; see ledger |
| Recovery and reliability | 2 | 1 | 0 | 2 | 1 | Mixed; see ledger |
| Deployment and operational readiness | 0 | 2 | 2 | 0 | 2 | Mixed; see ledger |
| **Total** | **22** | **10 (6 defects +4 absent controls/features)** | **10** | **13** | **5** | **NO-GO public launch;70% conclusive coverage** |

| Test discipline requested | Evidence reviewed | Assessment |
|---|---|---|
| Unit/boundary tests |Validation, dates, scoring, schema/index assertions; literal declarations across27 API test files |Meaningful source assertions exist; no current suite/coverage execution |
| Integration |Supertest+MongoMemory server/replica-set fixtures, admin and socket tests |Real local DB semantics are exercised by existing files; provider mocks remain a limitation |
| E2E |Historical browser fixture checks;10 full future journeys in register |Real signed-device/deployed E2E REQUIRES EXECUTION |
| Regression |Historical compliance/airport/Communities results and dependency mapping |Partial historical passes; no single current full-green baseline |
| API/negative/security |Ownership/RBAC/CSRF/block/status tests and route inventory |Source safeguards exist; exploit/abuse coverage incomplete and no penetration test performed |
| Database/concurrency |Unique indexes and transactions; existing small races |Actual indexes,50-user/10-seat case and multi-instance behavior REQUIRES EXECUTION |
| Performance/load/stress/spike/soak |Static bottleneck review and future workload specs |No measured capacity/latency claim |
| UI/accessibility/compatibility |Shared components and platform config; historical browser checks |Real rendering, screen readers, permissions, memory and new native artifact REQUIRES EXECUTION |
| Privacy/safety/store |Source policies, report/deletion controls and older readiness documents |Operational/legal/current-policy evidence UNABLE TO VERIFY |
| Recovery/observability |Durable queue logic and console/health/audit sources |Fault injection, restore drill and incident response REQUIRES EXECUTION |

## Section 5 — Detailed findings

Every finding is OPEN and was identified statically, not reproduced. Severity is assigned to impact, not certainty of production exploitation. F01 is the blocking P1. Optional/conditional iOS parity and externally supplied operations are explicitly distinguished in the defect register.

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


### Additional risk watchlist — not counted as confirmed defects

| Risk | Assessment | Evidence and recommendation |
|---|---|---|
| Current Next/dependency vulnerability status |UNABLE TO VERIFY; investigate before release |Admin lockfile resolves16.4.3 and implementation documentation records an advisory. Obtain exact advisory/affected range and supported patched version through a separately authorized review. No CVE or exploitability conclusion from this audit; no npm audit/contact to advisory services. |
| Sleeping host delays push/reminders/deletion |PARTIALLY OK deployment architecture |`render.yaml:6` uses free plan; workers run in `index.ts` and `push.ts` timers. Documentation warns of host sleep. Inspect actual hosting/worker contract and use always-running capacity for required SLAs. |
| Preview APK writes to same production API |PARTIALLY OK configuration |Both EAS profiles target the same HTTPS API. No isolated staging profile is committed. Keep future fixture/load/fault tests away from that endpoint; create approved isolation before beta testing. |
| Shared Socket.IO event transport/rate counters |PARTIALLY OK single-instance architecture |No distributed adapter/shared limiter store found. A second instance will not automatically share local EventEmitter invalidations/room events/quotas. Polling may recover state later but does not establish real-time parity. Add transport/worker ownership and test before horizontal scale. |
| Per-community write hotspot |PARTIALLY OK scalability |Membership, send, event creation and some group authorization writes serialize through Community.revision. Good consistency at small scale, but contention under heavy group traffic is unmeasured. Measure transaction retries/latency before redesign. |
| Offset Event Hub sort cost |PARTIALLY OK |`communities.ts:739` bounds limit and offset<=10000, but Popular/For You compute scores/sort and skip; concurrent mutations can shift offset pages. Prefer measured indexes/keyset ordering where needed. |
| Airport coverage and spoofing |REQUIRES EXECUTION / UNABLE TO VERIFY live state |Repository JSON has141 rows/141 unique source IDs, not proof of current DB import or enablement. Radius1km applies to reference-point mode; polygon mode intentionally uses500m perimeter allowance. Neither establishes whole-premises coverage/terminal access or tamper-proof GPS. |
| Belgharia synthetic airport |UNABLE TO VERIFY production status |Explicit demo seed is separate from startup. Do not assume it is disabled in live data. Operator should disable/isolate before public release; no DB check made. |
| Member email verification disabled in Blueprint; admin env mode |PARTIALLY OK intended configuration |`render.yaml` explicitly disables contact gate and chooses email/password admin mode, consistent with prior operator choices. Not an auth bypass by itself; accept anti-impersonation/brute-force/MFA posture explicitly before release. |
| iOS signing/bundle target |PARTIALLY OK / UNABLE TO VERIFY |No committed ios.bundleIdentifier or verified signing evidence. EAS cloud settings may supply information; do not claim ready iOS binary. |
| Readiness only checks Mongo connection |PARTIALLY OK |`app.ts:97` uses readyState; initialization/index/seed failure in `index.ts` can leave an accepted connection. Consider initialization/readiness distinction; test failure path before release. |

## Section 6 — Security findings

| Vulnerability/control gap | Severity | Affected component | Evidence | Potential impact | Remediation | Reference |
|---|---|---|---|---|---|---|
| F01 logout session not revoked |P1 |Member auth/signout/refresh |Settings.signout→clearSession; app logout deletes refresh only |Copied refresh remains usable after logout |Revocable session identity and correct lifecycle integration |OWASP API2:2023 / MASVS-AUTH |
| F14 document bytes not validated |P2 |Conversation attachments |chat.ts503..540 |Disguised unsafe documents delivered to matches |Content validation/quarantine/narrower type policy |OWASP File Upload Cheat Sheet |
| F02/F03 direct-message retry/persistence gap |P2 |Direct sends/media |chat.ts457/489 |Duplicate business action and inconsistent acknowledgements |Idempotency plus durable outbox/transaction |OWASP API6 / ASVS integrity |
| F08 retention mismatch |P2 |SupportTicket/policy |admin/models.ts87; policies line26 |Potential over-retention against published promise |Retention enforcement and legal/operator review |Data minimization/retention principles; current law not assessed |
| F12/F13 missing verified quality/monitoring controls |P2 |Release/operations |No repository CI or crash/trace integration found |Security regressions and incidents harder to detect |Enforced gates, privacy-safe telemetry and incident ownership |OWASP software assurance / MASVS |

Positive static security evidence: bcrypt cost12; cryptographically random refresh/session tokens stored hashed; JWT explicit HS256/issuer/audience/15m expiry; active/member role/sessionVersion checks per request; refresh consume is atomic; strict admin origin and CSRF; admin session idle/absolute expiry and credential-version binding; scoped permission checks/audit; Zod input selection/body bounds; private authenticated Cloudinary storage; image re-encoding/EXIF removal and pixel bounds; owner checks and expiring authorized downloads; block/status rechecks at REST/socket/push delivery; per-route/global limits.

No demonstrated authentication bypass, arbitrary private-chat read, plaintext member password or privileged-key exposure was found in the inspected branches. Those negative statements are limited observations, not proof of absence. NoSQL-injection/XSS/SSRF corpus, Git history secret review, native storage extraction, TLS/certificate behavior, platform policies, multi-socket/IP abuse and current dependency advisories need further authorized review. The short-lived attachment-link route rechecks pair access, but does not itself use the ordinary bearer-session middleware; verify intended link revocation after suspension/logout separately.

References identify review frameworks; no claim of complete OWASP/MASVS/WCAG conformance or current-policy verification is made. No attack payloads were sent.

## Section 7 — Database findings

Declared unique constraints protect User.email, Profile.user, ProfileSwipe user/target, Match.pairKey, Conversation.match, ActivityInterest activity/user, Community.slug, membership/community-user, community and group sequence/client IDs, reactions, notice delivery keys and push installation/token/job identities. Geo indexes exist for profile/activity/airport coordinates; time/order indexes support many feeds; TTLs exist for selected sessions/notices/onboarding evidence. Inspect actual installed indexes rather than assuming Mongoose declarations were applied successfully.

Critical concurrency mechanisms: conditional `$expr` capacity reservation with `$addToSet` in `acceptActivityInterest`; transactions for approval/group membership and open RSVP; Community revision locking for member counters/limits/send order; unique idempotency and monotonic sequences in group/community chat; refresh `findOneAndDelete`; optimistic concurrency in game state; leases and idempotent delivery keys in background queues. These justify narrow static OK entries but not a measured50-user concurrency pass.

Known integrity gaps: F07 signup partial records; F02/F03 direct-send retry/queue mismatch. Deletion is transactional, removes account-linked personal content, queues provider asset cleanup, increments sessionVersion and resweeps for late writes. Limited report text receives180-day expiry for deleted accounts; actual provider deletion/backup rotation remains unverified. F08 distinguishes SupportTicket from the general-report expiry already implemented.

No foreign-key enforcement comes from MongoDB references alone. Orphan/reference cleanup, legacy migrations/index collisions, TTL sweep delay, transaction retry ordering, deletion versus in-flight writes and counters require the cases in DB/REC and regression suites. Airport Conversation placeholder match IDs are intentionally used before permanent matching; do not automatically classify those temporary non-Match references as corruption.

Atlas backup frequency/retention/PITR, encryption/key policies, least-privilege DB credentials, restore procedures, recovery point/time objectives and tested rollback are UNABLE TO VERIFY. Repository documentation asks the operator to configure backups; it is not a backup artifact. No live query/restore was attempted.

## Section 8 — Performance and scalability findings

Concrete static hotspots: unpaginated direct inbox and two message queries per thread on recurring polling (F16); discovery repeatedly materializes eligible-user IDs with aggregation and large $in sets; per-subscriber auth/membership queries before invalidation plus10-second room rechecks; repeated4-second direct/event thread polls; computed Event Hub sort/offset; Community-level transaction hotspots; server-proxied private media buffered in RAM; in-memory multipart attachments up to20MB and repeated Sharp compression on the API process. These warrant measurement, not claims of current overload.

Good structures: bounded community/event/member/message pages; joined/read sequence boundaries; geo/index declarations; shared/private media decoding and compressed photos; selective per-event chat subscription; reply-focused community pushes rather than alerting every member; no50-event automatic main-chat announcement fan-out; worker leases and small batches.

Push processing is serial within a limited batch (default20 jobs) on a3-second timer with external HTTP calls/receipts. It is not “20 jobs every3 seconds” guaranteed throughput: network latency, receipts, retries and provider quotas determine actual capacity. Minute cleanup/reminders depend on a running process and DB. No 100/500/1000/5000/10000 concurrent-user capability is established.

Proposed targets: ordinary API p95<500ms; chat delivery p95<1s; representative-device cold start<3s; normal-load server errors<0.1%; crash-free sessions>=99.9%; zero duplicate matches/memberships/overbooking/lost acknowledged messages/unauthorized access. All actual values are REQUIRES EXECUTION. Test register LOAD/PERF specifies workload, metrics, preconditions, stop/acceptance criteria and12–24h soak. “Crash-free99.9%” requires a defined representative observation window/sample; a short local run cannot establish it.

## Section 9 — UI/UX, compatibility and accessibility

Mobile has shared teal/coral/ivory design primitives, busy/disabled buttons, error/empty notices, keyboard helpers and safe-area layout. Discover preloads photos/handles failed swipes and reduced motion. Community picker, explicit join, Chat/Events/Members, Event Hub and retained Add Status are implemented; latest Direct Chats/Plan Groups toggle is in the source. These support source-level consistency, not a full visual signoff.

Confirmed UI defects: F05 airport result uses list route; F11 segmented highlight ignores reduced motion. Header/icon labels, roles and some44+ touch targets are present. Comprehensive TalkBack/VoiceOver, font scaling, error announcements, focus return, contrast, accessible admin keyboard operation and all dialog confirmations need execution. `ScrollView` chat/history and high-card lists need device memory/frame observations; no virtualization performance verdict from source alone.

Android config: package `com.qfareapp.along`, versionCode7, foreground coarse/fine location, blocked broad media/storage/background location/audio/overlay permissions, Expo plugins for picker/location/notifications/secure-store. VersionCode7 is merely committed config; actual highest uploaded store code/signing is unknown. EAS production is Android App Bundle/store; preview is installable APK/internal. Both point to same production API and explicit live mode. Expo58.0.23 and Next16.4.3 appear in resolved locks. Supported OS/native manifest/ABI/16KB behavior must be checked on the final new artifact. Do not transfer build6 evidence to a future build.

iOS tablet/orientation/permission descriptions exist through Expo configuration, but bundle/signing readiness and remote push implementation are not complete/verified. Web uses memory-only session credentials while native uses SecureStore; refresh after browser reload behaves differently by design and requires UX acceptance. Device matrix covers budget/midrange/flagship Android, older/recent iPhones, tablets, small/large screens, low memory, weak/offline/changing networks and assistive access.

## Section 10 — Missing test evidence and regression priorities

27 API test files contain285 literal test declarations. They include meaningful rejection/ownership/concurrency/rollback assertions and in-memory DB integration; declarations are not coverage percentages or run counts. Some tests have loop-generated scenarios, and verification-specific cases are excluded. Browser scripts use intercepted fictional fixtures, valuable for UI but unable to prove deployed contracts/providers. No fresh suite, compiler, lint, build, native launch or coverage run was performed.

Missing/current evidence priorities:

1. F01 session invalidation and cross-device/account-switch replay.
2. F02/F03 exact-once logical direct send under lost response/queue outage; attachments too.
3. F04 >100-message history/read-boundary behavior and F05 airport navigation.
4. Mandatory50-user/10-free-seat races in both RSVP/approval modes, plus membership/match/worker concurrency.
5. Full actual mobile→API→Mongo→provider→notification journeys; live staging SMTP/Cloudinary/FCM.
6. Socket revoke/reconnect/idle expiry and multi-instance transports/limits if scaled.
7. Cross-module block/suspend/delete privacy including cached media and queued notifications.
8. Isolated restore/failure-injection and durable queue/rollback drills.
9. Representative signed-device, Android permissions/16KB/low-memory and iOS-scope checks.
10. Performance/load/spike/stress/soak and crash/latency observations; legal/store/operations review.

Member phone validation/SMSOTP is NOT APPLICABLE to current email-only member auth. Typing indicators, general user message deletion/conversation deletion and per-direct-chat mute were not established as implemented features; record their absence for product acceptance without calling them mandatory defects by default. Existing unmatch revokes conversation access; it is not a promise to physically erase both members' history.

## Section 11 — Deployment, privacy and store readiness

| Area | Assessment | Required evidence before production |
|---|---|---|
| Production config / origins |UNABLE TO VERIFY live values |Exact deployed commit, trusted admin origin, proxy base, HTTPS, stable secrets and configured providers. Earlier origin failure is explainable by strict equality; do not weaken allowlists to hide misconfiguration. |
| Environments |PARTIALLY OK |Separate staging data/providers/API for beta/testing; preview currently targets production. |
| CI/CD |NOT IMPLEMENTED in repository |Required checks and branch/deploy gates; build success alone is insufficient. |
| Monitoring |PARTIALLY OK basic health/audit; no integrated crash/alerts found |Actual request/error/latency/crash/queue alerting, named responder and incident runbook. |
| Background reliability |PARTIALLY OK architecture |Always-running host/worker, measured queue/reminder latency and graceful recovery. |
| Backup/restore/rollback |UNABLE TO VERIFY |Atlas backup/PITR evidence, restore drill with deletion reconciliation, RTO/RPO, known good compatible artifacts and approval path. |
| Dependencies |UNABLE TO VERIFY current vulnerability status |Resolve documented advisory for exact locked Next version; authorized supply-chain review and validated upgrade if applicable. |
| Android release |REQUIRES EXECUTION / Console UNABLE TO VERIFY |New signed AAB/manifest, store signing/package/version continuity, device/pre-launch tests and correct submission metadata. |
| iOS release |PARTIALLY OK / missing push |Bundle/signing/permission review and APNs implementation; optional scope decision required before iOS submission. |
| Privacy / Indian obligations |UNABLE TO VERIFY legal compliance |Named operator, applicable current law, data map/rights/retention/provider contracts and incident handling reviewed by responsible operator/legal adviser. |
| Adult dating/social safety |PARTIALLY OK source |18+ eligibility, policies and intake exist; actual queue staffing, child-safety contact/escalation/reporting and appeals must be demonstrated. |
| Store declarations/current policies |UNABLE TO VERIFY |Current Google/Apple policies, Data safety/privacy forms, age/content rating/minor restrictions, deletion/public URLs, reviewer access, signing and any developer-account testing requirements. |

The supplied support/privacy/child-safety email is configured in shared policies. Displaying it is not proof of a monitored mailbox, named legal operator or a staffed child-safety response process. No current external legal/store policy was checked; earlier policy documents are dated and cannot establish present legal compliance. No submission, deletion request to real users or third-party message was sent.

Public policy/deletion routes are implemented in source. Their actual live availability and values entered in Console were not requested or accessed. Deletion reports need provider/backups assessment; transport HTTPS must never be described as end-to-end chat encryption.

## Section 12 — Recommended action plan

### Must fix or explicitly resolve before public launch

1. F01: implement/verify server revocation for mobile logout and define active-session boundaries.
2. Resolve the documented Next advisory for the exact deployed dependency graph; record an authoritative disposition rather than infer a CVE.
3. Establish minimum crash/error/queue monitoring, always-running essential workers and human safety/incident ownership.
4. Enforce release quality gates and create isolated staging before executing this register.
5. Agree/complete reliable direct sends/history (F02–F04), fix airport route (F05), and approve secure member recovery (F17).
6. Reconcile published retention with support data and actual provider/backups practice; identify operator/legal/store decisions.

### Must test before launch

Run, only with later authorization, the 136-case register in an isolated environment and capture current-commit evidence. Prioritize P1/security/ownership/safety, exact-once sends,50-user seats, deletion/provider faults, full signed-device E2E, real FCM/SMTP/media, final permission/16KB artifact, backup restore and representative load. Validate version-skew/rollback and alert delivery. Close defects based on results; no current item is resolved by this report.

### Should fix before wider rollout

Connect or label inactive matching controls, correct health labels, honor motion preference, bound inbox/discovery work, improve document quarantine and default demo release validation. Measure offset sorting and room recheck costs. Raise scope for iOS push/signing only when an iOS release is intended.

### Can improve after a safely validated controlled launch

Virtualized long lists where measurements warrant, stronger personalization/reporting tools, additional accessibility automation, durable worker separation and shared Socket.IO/rate-limit infrastructure before multi-instance rollout. Do not introduce Redis or architectural rewrites solely from speculative scale.

### Future enhancements

Optional direct-chat typing/deletion/mute and richer event discovery can follow approved product requirements. Payments/ads and any excluded verification functionality require separate scoped assessment if introduced.

## Launch-readiness scorecard

| Category | Weight | Applicable items | Conclusively assessed | Requires execution | Unable to verify | Evidence-earned static score | Confidence | Critical blockers/conditions | Weighted points |
|---|---:|---:|---:|---:|---:|---:|---|---|---:|
| Functional correctness | 20% | 6 | 6 | 0 | 0 | 66.67% | Moderate | See ledger | 13.33 |
| Security | 20% | 6 | 6 | 0 | 0 | 75.00% | Moderate | F01 | 15.00 |
| Database integrity | 10% | 6 | 4 | 1 | 1 | 58.33% | Limited | See ledger | 5.83 |
| Performance and scalability | 10% | 6 | 3 | 3 | 0 | 25.00% | Limited | See ledger | 2.50 |
| API and integration quality | 10% | 6 | 5 | 1 | 0 | 50.00% | Limited | See ledger | 5.00 |
| Privacy and user safety | 10% | 6 | 5 | 0 | 1 | 66.67% | Limited | See ledger | 6.67 |
| UI/UX and accessibility | 5% | 6 | 3 | 3 | 0 | 33.33% | Limited | See ledger | 1.67 |
| Compatibility | 5% | 6 | 3 | 3 | 0 | 25.00% | Limited | See ledger | 1.25 |
| Recovery and reliability | 5% | 6 | 3 | 2 | 1 | 33.33% | Limited | See ledger | 1.67 |
| Deployment and operational readiness | 5% | 6 | 4 | 0 | 2 | 16.67% | Limited | Unproven operations | 0.83 |

**Evidence-earned static score: 53.75/100. Assessment coverage: 42/60 = 70%.** Of 60 assessment items, 22 are statically OK, 6 NOT OK, 10 PARTIALLY OK, 4 NOT IMPLEMENTED, 13 REQUIRES EXECUTION and 5 UNABLE TO VERIFY. No points are awarded for the 18 unknown items. Formula: category weight × (OK + 0.5 × partial) / all six applicable items. For comparison only, renormalizing each category to its conclusively assessed items gives 66.50/100; this assessed-only figure omits unknown risk and is not the headline score. Equal category ledger sizes make both raw and weighted coverage 70%. Scores describe this explicitly enumerated static checklist, not code coverage or a probability of successful operation. iOS push is conditional on an iOS release; removing that scope requires a separately recalculated scorecard.

## Management summary

| Metric | Result |
|---|---:|
| Modules identified / assessed |19 /19, static review at stated depth |
| Inspected file manifest entries |133 |
| Scored assessment items |60 |
| OK — STATICALLY VERIFIED |22 |
| NOT OK |6 |
| PARTIALLY OK |10 |
| NOT IMPLEMENTED |4 |
| REQUIRES EXECUTION |13 |
| UNABLE TO VERIFY |5 |
| Critical P0 / High P1 / Medium P2 / Low P3 findings |0 /1 /15 /1 |
| Missing checklist features/controls |4: member recovery, iOS push, repository CI and integrated telemetry; iOS item conditional |
| Specified future test scenarios / newly executed |136 /0 |
| Static evidence-earned score / coverage |53.75/100 /70% |
| Public launch recommendation |NO-GO: unresolved F01, plus outstanding mandatory validation/operational evidence |

Historical PASS evidence is listed separately and is not counted again in the 60 current static items.17 detailed findings can map to fewer ledger entries; neither count is a runtime failure rate. No claim that the entire sourcebase is defect-free or fully tested is made.

**Top10 launch risks:** (1)signout refresh replay; (2)duplicate/ambiguous direct sends; (3)truncated message history/read semantics; (4)unresolved dependency advisory; (5)unproven real-device/provider notifications; (6)missing release gates/telemetry; (7)sleep-delayed jobs and production-linked preview; (8)unproven backups/restore/rollback; (9)privacy retention/operator/safety/store evidence; (10)unmeasured query/room contention under growth.

**Top10 corrective actions:** (1)revoke mobile sessions properly; (2)idempotent direct sends and atomic/repairable outbox; (3)older paging/read watermarks; (4)triage dependency advisory; (5)create staging/CI gates; (6)configure/test monitoring and staffed escalation; (7)always-on worker/backup restore runbook; (8)validate final signed-device/provider journeys; (9)correct route/configuration/retention/recovery gaps; (10)measure then address database/list/socket bottlenecks.

**Mandatory validation:** AUTH-04/SEC-01/UAT-10; CHAT-02/03/04; PLAN-04/LOAD-09; COMM-02/03/04/05; EVT-01/03/04; PRIV-02/03/04; NOTIF-01..05 with iOS conditional; DB-02..05; REC-01..05; COMP matrix; PERF/LOAD authorized workload levels and all 10 E2E journeys.

**Internal alpha:** suitable only for later isolated tests with disposable data and known-issue disclosure. **Closed beta:** conditional after F01 and core operational/testing entry gates. **Public production:** NO-GO at this baseline; require retest and accountable release approval. No numeric score overrides a blocking P1 or missing mandatory safety/release evidence.

## Appendix A — Complete scored assessment ledger

Only this ledger produces the headline statistics. A structural OK is intentionally narrow.

| ID | Category | Assessment item | Status | Evidence / validation |
|---|---|---|---|---|
| FN1 | Functional correctness | Profile editing derives ownership from authenticated user | OK — STATICALLY VERIFIED | apps/api/src/app.ts:267 |
| FN2 | Functional correctness | Match/conversation uniqueness and mutual consent | OK — STATICALLY VERIFIED | apps/api/src/chat.ts:36 |
| FN3 | Functional correctness | Community join/leave and scoped moderation | OK — STATICALLY VERIFIED | apps/api/src/community-service.ts:89 |
| FN4 | Functional correctness | Event approval/open RSVP architecture | OK — STATICALLY VERIFIED | apps/api/src/community-plans.ts:40 |
| FN5 | Functional correctness | Private chat can retrieve older history beyond latest 100 | NOT OK | F04 |
| FN6 | Functional correctness | Member forgot-password/reset journey | NOT IMPLEMENTED | F17 |
| SE1 | Security | Password hashing and random hashed refresh tokens | OK — STATICALLY VERIFIED | apps/api/src/auth.ts:25 |
| SE2 | Security | JWT algorithm/issuer/audience/status checks | OK — STATICALLY VERIFIED | apps/api/src/auth.ts:81 |
| SE3 | Security | Admin server RBAC, strict origin and CSRF | OK — STATICALLY VERIFIED | apps/api/src/admin/security.ts:111 |
| SE4 | Security | Decoded/re-encoded private image storage | OK — STATICALLY VERIFIED | apps/api/src/compress-photo.ts:6 |
| SE5 | Security | Mobile logout invalidates server credentials | NOT OK | F01 |
| SE6 | Security | Non-image document content validation/quarantine | PARTIALLY OK | F14 |
| DB1 | Database integrity | Declared unique indexes for users/pairs/memberships | OK — STATICALLY VERIFIED | apps/api/src/models.ts; community-models.ts |
| DB2 | Database integrity | Atomic capacity reservations and transactional acceptance | OK — STATICALLY VERIFIED | apps/api/src/activities.ts:360 |
| DB3 | Database integrity | Transactional community counters and message sequence | OK — STATICALLY VERIFIED | apps/api/src/community-service.ts:89 |
| DB4 | Database integrity | Registration user/profile/session creation is all-or-nothing | PARTIALLY OK | F07 |
| DB5 | Database integrity | Actual production indexes and replica-set behavior | REQUIRES EXECUTION | DB-02 |
| DB6 | Database integrity | Atlas backup/PITR/retention configuration | UNABLE TO VERIFY | DB-04 |
| PE1 | Performance and scalability | Discovery eligible-user materialization bounded at database | PARTIALLY OK | apps/api/src/discovery.ts:45 |
| PE2 | Performance and scalability | Conversation list pagination/bounded query fan-out | PARTIALLY OK | F16 |
| PE3 | Performance and scalability | Polling and per-subscriber authorization query cost | PARTIALLY OK | apps/api/src/community-sockets.ts:97 |
| PE4 | Performance and scalability | API and chat latency targets | REQUIRES EXECUTION | PERF-01 |
| PE5 | Performance and scalability | 100 to 10,000 active-user workloads | REQUIRES EXECUTION | LOAD-01 through LOAD-05 |
| PE6 | Performance and scalability | Stress/spike/12–24-hour soak capacity | REQUIRES EXECUTION | LOAD-06 through LOAD-08 |
| AP1 | API and integration quality | Explicit input schemas and owner-scoped mutations | OK — STATICALLY VERIFIED | apps/api/src/validation.ts |
| AP2 | API and integration quality | Error envelope, body bounds and database fail-closed | OK — STATICALLY VERIFIED | apps/api/src/app.ts:91 |
| AP3 | API and integration quality | Vibe server scoring, revision and consent modes | OK — STATICALLY VERIFIED | apps/api/src/vibe-checks.ts:398 |
| AP4 | API and integration quality | Airport result opens selected direct conversation | NOT OK | F05 |
| AP5 | API and integration quality | Admin health reports actual service capabilities | NOT OK | F10 |
| AP6 | API and integration quality | Deployed mobile/admin/API contracts and origin configuration | REQUIRES EXECUTION | API-01 |
| PR1 | Privacy and user safety | Backend block/report enforcement and report evidence | OK — STATICALLY VERIFIED | apps/api/src/safety.ts:61 |
| PR2 | Privacy and user safety | Account deletion and durable media retry structure | OK — STATICALLY VERIFIED | apps/api/src/account-deletion.ts:92 |
| PR3 | Privacy and user safety | Public/in-app privacy, terms, child safety and deletion pages | OK — STATICALLY VERIFIED | packages/policies/index.js |
| PR4 | Privacy and user safety | All retention promises mapped to implemented cleanup | PARTIALLY OK | F08 |
| PR5 | Privacy and user safety | Operational child-safety staffing/escalation response | PARTIALLY OK | packages/policies/index.js:30 |
| PR6 | Privacy and user safety | Applicable Indian privacy/store declarations and operator identity | UNABLE TO VERIFY | PRIV-04 |
| UI1 | UI/UX and accessibility | Shared branded components, keyboard and safe-area structure | OK — STATICALLY VERIFIED | apps/mobile/src/components/ui.tsx |
| UI2 | UI/UX and accessibility | Discovery swipe animation and reduced-motion implementation | OK — STATICALLY VERIFIED | apps/mobile/src/components/DiscoveryCard.tsx |
| UI3 | UI/UX and accessibility | Segmented chat toggle respects reduced motion | NOT OK | F11 |
| UI4 | UI/UX and accessibility | TalkBack/VoiceOver/focus/contrast/font scaling | REQUIRES EXECUTION | UI-02 |
| UI5 | UI/UX and accessibility | Keyboard, small screens and destructive confirmations | REQUIRES EXECUTION | UI-03 |
| UI6 | UI/UX and accessibility | All end-to-end visual journeys on real devices | REQUIRES EXECUTION | UAT-01 through UAT-10 |
| CO1 | Compatibility | Android package, EAS AAB/APK profiles and permission configuration | OK — STATICALLY VERIFIED | apps/mobile/app.json; eas.json |
| CO2 | Compatibility | Native iOS remote push registration and delivery support | NOT IMPLEMENTED | F09; required only for iOS release |
| CO3 | Compatibility | iOS bundle identifier/signing/release profile evidence | PARTIALLY OK | apps/mobile/app.json:11 |
| CO4 | Compatibility | Representative Android and iOS devices | REQUIRES EXECUTION | COMP-01 |
| CO5 | Compatibility | Final merged manifest, ABI and 16 KB runtime | REQUIRES EXECUTION | COMP-03 |
| CO6 | Compatibility | FCM permission/foreground/background/killed-app delivery | REQUIRES EXECUTION | NOTIF-02 |
| RE1 | Recovery and reliability | Durable push leases, bounded retries and receipts | OK — STATICALLY VERIFIED | apps/api/src/push.ts:327 |
| RE2 | Recovery and reliability | Transactional deletion, provider retries and late-write sweeps | OK — STATICALLY VERIFIED | apps/api/src/account-deletion.ts:92 |
| RE3 | Recovery and reliability | Direct message success is recoverable after push enqueue failure | NOT OK | F03 |
| RE4 | Recovery and reliability | Database/provider/network failure injection | REQUIRES EXECUTION | REC-01 |
| RE5 | Recovery and reliability | Offline/background/reconnect state recovery | REQUIRES EXECUTION | REC-02 |
| RE6 | Recovery and reliability | Demonstrated restore drill and RTO/RPO | UNABLE TO VERIFY | DB-04 |
| OP1 | Deployment and operational readiness | Repository-enforced CI lint/typecheck/test/build quality gates | NOT IMPLEMENTED | F12 |
| OP2 | Deployment and operational readiness | Integrated crash/error/latency alerting and tracing | NOT IMPLEMENTED | F13 |
| OP3 | Deployment and operational readiness | Always-running hosting and isolated preview environment | PARTIALLY OK | render.yaml; apps/mobile/eas.json |
| OP4 | Deployment and operational readiness | Dependency vulnerability advisory disposition | PARTIALLY OK | docs/along-communities.md:118 |
| OP5 | Deployment and operational readiness | Live deployment versions/secrets/origins/rollback configuration | UNABLE TO VERIFY | docs/deployment.md |
| OP6 | Deployment and operational readiness | Store signing, declarations, reviewer access and release approval | UNABLE TO VERIFY | docs/google-play-readiness.md |

## Appendix B — API inventory and contract assessment

This source inventory locates literal registrations and manually expanded loop routes. It is **not an OpenAPI schema or per-endpoint runtime validation**. Express mounted prefixes are applied below; routers can expose several verbs on one path. Dynamic route expansion is explicitly identified. Face-verification routes are omitted. No live API was called.

Contract abbreviations apply to each row:
- **P:** public; route-specific input credentials/rate limiting where applicable. Public presence is intentional for auth/policy/health/catalog, not automatically a vulnerability.
- **M:** member bearer token via authenticate; active, non-admin account and sessionVersion validated; ownership derived from req.userId. Onboarding/push/safety do not require fully activated discovery.
- **R:** M plus requireReady adult/profile/consent/contact-policy eligibility; handler applies pair/owner/member/participant access as appropriate.
- **A:** admin cookie + adminAuth for protected routes, server permission in handler/subrouter; writes require exact Origin+CSRF and generally audit. Admin auth/config/login/recover are pre-auth exceptions.
- **L:** short-lived signed attachment link plus current conversation access checks; not ordinary bearer-authenticated.
- **G:** global HTTP quotas before handlers; defaults1200/IP/min and120/member-or-IP/min. Local route limits add constraints. In-memory default store is not shared across instances.
- **E:** ordinary responses use data or data.items/cursor; successful mutation can be204; errors generally shared400/401/403/404/409/429/503/500 envelope. Public policy uses HTML; media uses binary; health uses status object. Actual status/shape correctness requires execution.
- **V:** validation uses a route's Zod schema/ID helper/access function where input exists; exact mandatory fields and bounds must be taken from the cited handler. Inputless GETs need no body schema. This inventory does not assert every path uses identical validation.
- **PG:** pagination/caps vary by handler: community/event/member/group-message feeds bounded; plans have bounded browse; direct inbox lacks pagination and direct history is latest100 only; airport search capped40; admin lists use bounded helper/list handlers with per-module differences.
- **Purpose/service:** row path describes operation; controller is cited source; shared authorization/service for R families is detailed in the module table. Sensitive endpoints are explicitly discussed in F01–F17. Every unexercised endpoint remains REQUIRES EXECUTION for response, authorization and rate-limit behavior.

The table's uniform contract codes are family inheritance, not proof of every branch. Full request/response examples, route-specific status/limits and actual policy coverage remain future API-01/API-02 work; code links are the authoritative source available here.


**Inventory count:** 212 in-scope method/path entries (196 literal registrations and16 loop-expanded routes). Two excluded admin verification registrations are omitted from198 located literals. This is a static lexical inventory, not a guarantee no registration exists in another syntax. Query variants are one endpoint, not additional counts.

| Method | Mounted route | Purpose | Auth / authorization contract | Input / response / error / limits / paging | Controller/source | Runtime status |
|---|---|---|---|---|---|---|
| GET | `/api/v1/activities/categories` | Read activities / categories | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:485 | REQUIRES EXECUTION |
| GET | `/api/v1/activities/browse` | Read activities / browse | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:548 | REQUIRES EXECUTION |
| GET | `/api/v1/activities/expiring` | Read activities / expiring | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:794 | REQUIRES EXECUTION |
| GET | `/api/v1/activities/:id` | Read activities / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:808 | REQUIRES EXECUTION |
| PATCH | `/api/v1/activities/:id/state` | Mutate :id / state | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:814 | REQUIRES EXECUTION |
| POST | `/api/v1/activities/:id/interests` | Mutate :id / interests | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:919 | REQUIRES EXECUTION |
| POST | `/api/v1/activities/:id/save` | Mutate :id / save | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:960 | REQUIRES EXECUTION |
| DELETE | `/api/v1/activities/:id/save` | Mutate :id / save | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:969 | REQUIRES EXECUTION |
| POST | `/api/v1/activities/:id/interests/:interestId/decline` | Mutate :interestId / decline | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/activities.ts:976 | REQUIRES EXECUTION |
| GET | `/api/v1/airports/airports` | Read airports / airports | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:286 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/nearby` | Mutate airports / nearby | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:304 | REQUIRES EXECUTION |
| GET | `/api/v1/airports/me` | Read airports / me | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:330 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/check-in` | Mutate airports / check-in | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:341 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/presence` | Mutate airports / presence | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:384 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/check-out` | Mutate airports / check-out | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:426 | REQUIRES EXECUTION |
| GET | `/api/v1/airports/discover` | Read airports / discover | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:430 | REQUIRES EXECUTION |
| GET | `/api/v1/airports/profiles/:id` | Read profiles / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:491 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/connections` | Mutate airports / connections | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:536 | REQUIRES EXECUTION |
| GET | `/api/v1/airports/connections` | Read airports / connections | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:608 | REQUIRES EXECUTION |
| GET | `/api/v1/airports/notices` | Read airports / notices | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:644 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/notices/:id/presented` | Mutate :id / presented | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:702 | REQUIRES EXECUTION |
| POST | `/api/v1/airports/connections/:id/decision` | Mutate :id / decision | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/airports.ts:710 | REQUIRES EXECUTION |
| GET | `/health` | Liveness | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:94 | REQUIRES EXECUTION |
| GET | `/ready` | DB connection readiness | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:97 | REQUIRES EXECUTION |
| POST | `/api/v1/auth/register` | Create member account | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:140 | REQUIRES EXECUTION |
| POST | `/api/v1/auth/login` | Sign in | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:169 | REQUIRES EXECUTION |
| POST | `/api/v1/auth/refresh` | Rotate refresh session | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:194 | REQUIRES EXECUTION |
| POST | `/api/v1/auth/logout` | End session | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:210 | REQUIRES EXECUTION |
| GET | `/api/v1/categories` | Read v1 / categories | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:217 | REQUIRES EXECUTION |
| GET | `/api/v1/users/me` | Read users / me | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:227 | REQUIRES EXECUTION |
| DELETE | `/api/v1/users/me` | Mutate users / me | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:246 | REQUIRES EXECUTION |
| PATCH | `/api/v1/profiles/me` | Mutate profiles / me | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:267 | REQUIRES EXECUTION |
| GET | `/api/v1/activities` | Read v1 / activities | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:280 | REQUIRES EXECUTION |
| POST | `/api/v1/activities` | Mutate v1 / activities | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:317 | REQUIRES EXECUTION |
| PATCH | `/api/v1/activities/:id` | Mutate activities / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:416 | REQUIRES EXECUTION |
| DELETE | `/api/v1/activities/:id` | Mutate activities / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/app.ts:564 | REQUIRES EXECUTION |
| GET | `/api/v1/conversations/attachments/:token` | Read attachments / :token | L; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:295 | REQUIRES EXECUTION |
| GET | `/api/v1/conversations` | Read v1 / conversations | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:332 | REQUIRES EXECUTION |
| GET | `/api/v1/conversations/:id` | Read conversations / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:408 | REQUIRES EXECUTION |
| POST | `/api/v1/conversations/:id/messages` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:457 | REQUIRES EXECUTION |
| POST | `/api/v1/conversations/:id/attachments` | Mutate :id / attachments | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:489 | REQUIRES EXECUTION |
| GET | `/api/v1/conversations/:id/messages/:messageId/attachment` | Read scoped messages | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:575 | REQUIRES EXECUTION |
| POST | `/api/v1/conversations/:id/messages/:messageId/attachment-link` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:591 | REQUIRES EXECUTION |
| POST | `/api/v1/conversations/:id/unmatch` | Mutate :id / unmatch | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/chat.ts:617 | REQUIRES EXECUTION |
| GET | `/api/v1/communities` | Read v1 / communities | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:124 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/notices` | Read communities / notices | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:199 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/notices/read` | Mutate notices / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:223 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id` | Read communities / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:230 | REQUIRES EXECUTION |
| PATCH | `/api/v1/communities/:id/preferences` | Mutate :id / preferences | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:241 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id/members` | Scoped membership/moderation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:247 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id/messages` | Read scoped messages | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:298 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/messages` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:306 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/read` | Mutate :id / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:315 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/messages/:messageId/react` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:331 | REQUIRES EXECUTION |
| DELETE | `/api/v1/communities/:id/messages/:messageId` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:366 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/messages/:messageId/pin` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:414 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/members/:userId/moderate` | Scoped membership/moderation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:445 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/report` | Mutate :id / report | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:465 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id/reports` | Scoped safety report operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:518 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/reports/:reportId/resolve` | Scoped safety report operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:543 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/plans/:planId/remove` | Event discovery/management | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:580 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id/plans/similar` | Event discovery/management | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:624 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id/plans/:planId/participants` | Event participation management | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:659 | REQUIRES EXECUTION |
| DELETE | `/api/v1/communities/:id/plans/:planId/participants/:userId` | Event participation management | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:702 | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/plans/:planId/participants/:userId/approve` | Event participation management | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:719 | REQUIRES EXECUTION |
| GET | `/api/v1/communities/:id/plans` | Event discovery/management | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:739 | REQUIRES EXECUTION |
| GET | `/api/v1/discovery` | Read v1 / discovery | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:166 | REQUIRES EXECUTION |
| GET | `/api/v1/discovery/likes` | Read discovery / likes | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:278 | REQUIRES EXECUTION |
| GET | `/api/v1/discovery/liked-me` | Read discovery / liked-me | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:315 | REQUIRES EXECUTION |
| GET | `/api/v1/discovery/like-notifications` | Read discovery / like-notifications | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:355 | REQUIRES EXECUTION |
| POST | `/api/v1/discovery/like-notifications/:id/read` | Mutate :id / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:393 | REQUIRES EXECUTION |
| GET | `/api/v1/discovery/:id` | Read discovery / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:414 | REQUIRES EXECUTION |
| POST | `/api/v1/discovery/:id/action` | Mutate :id / action | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/discovery.ts:480 | REQUIRES EXECUTION |
| GET | `/api/v1/notifications` | Read v1 / notifications | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/notifications.ts:33 | REQUIRES EXECUTION |
| POST | `/api/v1/notifications/:id/read` | Mutate :id / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/notifications.ts:79 | REQUIRES EXECUTION |
| POST | `/api/v1/notifications/:id/conversation` | Mutate :id / conversation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/notifications.ts:106 | REQUIRES EXECUTION |
| GET | `/api/v1/onboarding` | Read v1 / onboarding | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:314 | REQUIRES EXECUTION |
| POST | `/api/v1/onboarding/complete-quick-start` | Mutate onboarding / complete-quick-start | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:414 | REQUIRES EXECUTION |
| GET | `/api/v1/profile/completion` | Read profile / completion | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:445 | REQUIRES EXECUTION |
| PATCH | `/api/v1/profile/dating-preferences` | Mutate profile / dating-preferences | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:448 | REQUIRES EXECUTION |
| PATCH | `/api/v1/profile/eligibility` | Mutate profile / eligibility | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:478 | REQUIRES EXECUTION |
| POST | `/api/v1/profile/activate-discovery` | Mutate profile / activate-discovery | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:544 | REQUIRES EXECUTION |
| PATCH | `/api/v1/profile/optional` | Mutate profile / optional | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:566 | REQUIRES EXECUTION |
| POST | `/api/v1/onboarding/events` | Mutate onboarding / events | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:603 | REQUIRES EXECUTION |
| POST | `/api/v1/auth/contact/request` | Mutate contact / request | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:626 | REQUIRES EXECUTION |
| POST | `/api/v1/auth/contact/verify` | Mutate contact / verify | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:678 | REQUIRES EXECUTION |
| POST | `/api/v1/profile/photos` | Mutate profile / photos | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:724 | REQUIRES EXECUTION |
| GET | `/api/v1/profile/photos/:id` | Read photos / :id | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:784 | REQUIRES EXECUTION |
| POST | `/api/v1/profile/photos/:id/main` | Mutate :id / main | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:818 | REQUIRES EXECUTION |
| DELETE | `/api/v1/profile/photos/:id` | Mutate photos / :id | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:834 | REQUIRES EXECUTION |
| GET | `/api/v1/plan-groups` | Read v1 / plan-groups | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:97 | REQUIRES EXECUTION |
| GET | `/api/v1/plan-groups/for-plan/:id` | Read for-plan / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:124 | REQUIRES EXECUTION |
| POST | `/api/v1/plan-groups` | Mutate v1 / plan-groups | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:159 | REQUIRES EXECUTION |
| GET | `/api/v1/plan-groups/:id` | Read plan-groups / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:230 | REQUIRES EXECUTION |
| PATCH | `/api/v1/plan-groups/:id/preferences` | Mutate :id / preferences | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:265 | REQUIRES EXECUTION |
| POST | `/api/v1/plan-groups/:id/messages/:messageId/action` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:271 | REQUIRES EXECUTION |
| PATCH | `/api/v1/plan-groups/:id/settings` | Mutate :id / settings | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:338 | REQUIRES EXECUTION |
| DELETE | `/api/v1/plan-groups/:id/members/:userId` | Scoped membership/moderation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:374 | REQUIRES EXECUTION |
| POST | `/api/v1/plan-groups/:id/messages` | Scoped message operation | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:426 | REQUIRES EXECUTION |
| POST | `/api/v1/plan-groups/:id/read` | Mutate :id / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/plan-groups.ts:488 | REQUIRES EXECUTION |
| GET | `/api/v1/games` | Read v1 / games | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:573 | REQUIRES EXECUTION |
| GET | `/api/v1/games/connections` | Read games / connections | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:589 | REQUIRES EXECUTION |
| GET | `/api/v1/games/conversation/:id` | Read conversation / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:607 | REQUIRES EXECUTION |
| GET | `/api/v1/games/invitations` | Read games / invitations | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:638 | REQUIRES EXECUTION |
| POST | `/api/v1/games/invitations` | Mutate games / invitations | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:654 | REQUIRES EXECUTION |
| POST | `/api/v1/games/invitations/:id/cancel` | Mutate :id / cancel | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:659 | REQUIRES EXECUTION |
| POST | `/api/v1/games/invitations/:id/:action` | Mutate :id / :action | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:697 | REQUIRES EXECUTION |
| GET | `/api/v1/games/sessions` | Read games / sessions | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:784 | REQUIRES EXECUTION |
| GET | `/api/v1/games/sessions/:id` | Read sessions / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:801 | REQUIRES EXECUTION |
| GET | `/api/v1/games/sessions/:id/results` | Read :id / results | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:804 | REQUIRES EXECUTION |
| POST | `/api/v1/games/sessions/:id/rematch` | Mutate :id / rematch | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:820 | REQUIRES EXECUTION |
| GET | `/api/v1/games/sessions/:id/plan-suggestions` | Read :id / plan-suggestions | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:865 | REQUIRES EXECUTION |
| POST | `/api/v1/games/sessions/:id/make-plan` | Mutate :id / make-plan | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:918 | REQUIRES EXECUTION |
| POST | `/delete-account` | Mutate delete-account | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/public-policies.ts:22 | REQUIRES EXECUTION |
| PUT | `/api/v1/push-devices` | Mutate v1 / push-devices | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/push.ts:109 | REQUIRES EXECUTION |
| DELETE | `/api/v1/push-devices/:installationId` | Mutate push-devices / :installationId | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/push.ts:142 | REQUIRES EXECUTION |
| GET | `/api/v1/blocks` | Read v1 / blocks | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/safety.ts:35 | REQUIRES EXECUTION |
| DELETE | `/api/v1/blocks/:id` | Mutate blocks / :id | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/safety.ts:46 | REQUIRES EXECUTION |
| POST | `/api/v1/blocks` | Mutate v1 / blocks | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/safety.ts:61 | REQUIRES EXECUTION |
| POST | `/api/v1/reports` | Scoped safety report operation | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/safety.ts:89 | REQUIRES EXECUTION |
| GET | `/api/v1/social/categories` | Read social / categories | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:447 | REQUIRES EXECUTION |
| GET | `/api/v1/social/settings` | Read social / settings | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:458 | REQUIRES EXECUTION |
| PATCH | `/api/v1/social/settings` | Mutate social / settings | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:483 | REQUIRES EXECUTION |
| GET | `/api/v1/social/connections` | Read social / connections | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:514 | REQUIRES EXECUTION |
| GET | `/api/v1/social/feed` | Read social / feed | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:521 | REQUIRES EXECUTION |
| GET | `/api/v1/social/tray` | Read social / tray | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:595 | REQUIRES EXECUTION |
| POST | `/api/v1/social/moments` | Mutate social / moments | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:662 | REQUIRES EXECUTION |
| GET | `/api/v1/social/moments/:id` | Read moments / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:785 | REQUIRES EXECUTION |
| GET | `/api/v1/social/moments/:id/media` | Read :id / media | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:789 | REQUIRES EXECUTION |
| DELETE | `/api/v1/social/moments/:id` | Mutate moments / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:794 | REQUIRES EXECUTION |
| PATCH | `/api/v1/social/moments/:id/audience` | Mutate :id / audience | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:806 | REQUIRES EXECUTION |
| POST | `/api/v1/social/moments/:id/views` | Mutate :id / views | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:836 | REQUIRES EXECUTION |
| GET | `/api/v1/social/moments/:id/views` | Read :id / views | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:855 | REQUIRES EXECUTION |
| PUT | `/api/v1/social/moments/:id/reaction` | Mutate :id / reaction | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:882 | REQUIRES EXECUTION |
| GET | `/api/v1/social/moments/:id/reactions` | Read :id / reactions | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:908 | REQUIRES EXECUTION |
| DELETE | `/api/v1/social/moments/:id/reaction` | Mutate :id / reaction | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:935 | REQUIRES EXECUTION |
| POST | `/api/v1/social/moments/:id/replies` | Mutate :id / replies | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:944 | REQUIRES EXECUTION |
| GET | `/api/v1/social/moments/:id/share-recipients` | Read :id / share-recipients | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:969 | REQUIRES EXECUTION |
| POST | `/api/v1/social/moments/:id/share` | Mutate :id / share | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:996 | REQUIRES EXECUTION |
| POST | `/api/v1/social/moments/:id/report` | Mutate :id / report | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:1021 | REQUIRES EXECUTION |
| POST | `/api/v1/social/moments/:id/make-plan` | Mutate :id / make-plan | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:1047 | REQUIRES EXECUTION |
| GET | `/api/v1/social/invitations` | Read social / invitations | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:1072 | REQUIRES EXECUTION |
| POST | `/api/v1/social/invitations/:id/respond` | Mutate :id / respond | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:1108 | REQUIRES EXECUTION |
| GET | `/api/v1/social/notifications` | Read social / notifications | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:1221 | REQUIRES EXECUTION |
| POST | `/api/v1/social/notifications/:id/read` | Mutate :id / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:1273 | REQUIRES EXECUTION |
| GET | `/api/v1/vibe-checks/mine` | Read vibe-checks / mine | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:156 | REQUIRES EXECUTION |
| PUT | `/api/v1/vibe-checks/mine` | Mutate vibe-checks / mine | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:186 | REQUIRES EXECUTION |
| GET | `/api/v1/vibe-checks/inbox` | Read vibe-checks / inbox | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:235 | REQUIRES EXECUTION |
| POST | `/api/v1/vibe-checks/attempts/:id/read` | Mutate :id / read | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:294 | REQUIRES EXECUTION |
| POST | `/api/v1/vibe-checks/attempts/:id/decision` | Mutate :id / decision | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:311 | REQUIRES EXECUTION |
| GET | `/api/v1/vibe-checks/profiles/:id` | Read profiles / :id | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:371 | REQUIRES EXECUTION |
| POST | `/api/v1/vibe-checks/profiles/:id/attempt` | Mutate :id / attempt | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/vibe-checks.ts:398 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/airports` | Read admin / airports | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/airports.ts:104 | REQUIRES EXECUTION |
| PATCH | `/api/v1/admin/airports/:id/controls` | Mutate :id / controls | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/airports.ts:109 | REQUIRES EXECUTION |
| PATCH | `/api/v1/admin/airports/:id` | Mutate airports / :id | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/airports.ts:135 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/communities` | Read admin / communities | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:53 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/communities/seed` | Mutate communities / seed | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:58 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/communities` | Mutate admin / communities | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:72 | REQUIRES EXECUTION |
| PATCH | `/api/v1/admin/communities/:id` | Mutate communities / :id | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:97 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/communities/:id/members` | Scoped membership/moderation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:134 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/communities/:id/members/:userId` | Scoped membership/moderation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:161 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/communities/:id/reports` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:191 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/communities/:id/messages/:messageId/remove` | Scoped message operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:199 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/communities/:id/plans` | Event discovery/management | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:236 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/communities/:id/plans/:planId/remove` | Event discovery/management | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/communities.ts:245 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/games/questions` | Read games / questions | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/play.ts:33 | REQUIRES EXECUTION |
| PATCH | `/api/v1/admin/games/settings` | Mutate games / settings | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/play.ts:106 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/auth/config` | Read auth / config | P; admin origin/input controls; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:114 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/auth/login` | Sign in | P; admin origin/input controls; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:122 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/auth/recover` | Mutate auth / recover | P; admin origin/input controls; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:241 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/auth/me` | Read auth / me | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:316 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/auth/logout` | End session | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:324 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/auth/revoke-sessions` | Mutate auth / revoke-sessions | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:335 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/onboarding/analytics` | Read onboarding / analytics | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:346 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/dashboard` | Read admin / dashboard | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:351 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/users` | Read admin / users | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:499 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/users/:id` | Read users / :id | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:556 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/users/:id/action` | Mutate :id / action | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:603 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/users-export` | Read admin / users-export | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:682 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/activities` | Read admin / activities | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:776 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/activities/:id/action` | Mutate :id / action | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:804 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/categories` | Read admin / categories | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:834 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/categories` | Mutate admin / categories | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:898 | REQUIRES EXECUTION |
| PATCH | `/api/v1/admin/categories/:id` | Mutate categories / :id | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:916 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/reports` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:953 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/reports/:id/review` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:967 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/matching` | Read/save matching configuration (F06) | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:1060 | REQUIRES EXECUTION |
| PUT | `/api/v1/admin/matching` | Read/save matching configuration (F06) | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:1079 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/audit-logs` | Read admin / audit-logs | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:1126 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/roles` | Read admin / roles | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:1140 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/system-health` | Admin runtime capability labels (F10) | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/router.ts:1150 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/social/analytics` | Read social / analytics | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/social.ts:22 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/social/reports` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/social.ts:75 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/social/reports/:id` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/social.ts:105 | REQUIRES EXECUTION |
| GET | `/api/v1/admin/social/reports/:id/media` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/social.ts:145 | REQUIRES EXECUTION |
| POST | `/api/v1/admin/social/reports/:id/moderate` | Scoped safety report operation | A; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/admin/social.ts:168 | REQUIRES EXECUTION |
| PATCH | `/api/v1/onboarding/vibes` | Mutate onboarding / vibes | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:381 (loop expanded) | REQUIRES EXECUTION |
| PATCH | `/api/v1/onboarding/first-plan` | Mutate onboarding / first-plan | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:381 (loop expanded) | REQUIRES EXECUTION |
| PATCH | `/api/v1/onboarding/relationship-intent` | Mutate onboarding / relationship-intent | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:381 (loop expanded) | REQUIRES EXECUTION |
| PATCH | `/api/v1/onboarding/location` | Mutate onboarding / location | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:381 (loop expanded) | REQUIRES EXECUTION |
| PATCH | `/api/v1/onboarding/personality` | Mutate onboarding / personality | M; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/onboarding.ts:381 (loop expanded) | REQUIRES EXECUTION |
| GET | `/api/v1/social/my-moments` | Read social / my-moments | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:648 (loop expanded) | REQUIRES EXECUTION |
| GET | `/api/v1/social/my-archive` | Read social / my-archive | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/social.ts:648 (loop expanded) | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/join` | Mutate :id / join | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:237 (loop expanded) | REQUIRES EXECUTION |
| POST | `/api/v1/communities/:id/leave` | Mutate :id / leave | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/communities.ts:237 (loop expanded) | REQUIRES EXECUTION |
| POST | `/api/v1/games/sessions/:id/ready` | Mutate :id / ready | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:811 (loop expanded) | REQUIRES EXECUTION |
| POST | `/api/v1/games/sessions/:id/answers` | Mutate :id / answers | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:811 (loop expanded) | REQUIRES EXECUTION |
| POST | `/api/v1/games/sessions/:id/leave` | Mutate :id / leave | R; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/play.ts:811 (loop expanded) | REQUIRES EXECUTION |
| GET | `/terms` | Read terms | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/public-policies.ts:19 (loop expanded) | REQUIRES EXECUTION |
| GET | `/privacy` | Read privacy | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/public-policies.ts:19 (loop expanded) | REQUIRES EXECUTION |
| GET | `/child-safety` | Read child-safety | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/public-policies.ts:19 (loop expanded) | REQUIRES EXECUTION |
| GET | `/delete-account` | Read delete-account | P; object checks per handler | V / E / G / PG; see family legend and handler | apps/api/src/public-policies.ts:19 (loop expanded) | REQUIRES EXECUTION |

Socket contract inventory: /play uses game:join/ready/answer/leave with authenticated per-action session authorization, server-side mutation and per-socket burst guard. /communities uses community:subscribe/unsubscribe/message:send and event:subscribe; callbacks/invalidations are scoped, no community message body is broadcast to room without per-recipient REST controls. Revalidation occurs on action/delivery and periodically10s. The global HTTP limiter does not apply to WebSocket event work; per-socket guards and shared service quotas apply. Multiple connections/instances require security/load validation.

## Appendix C — Existing API test source inventory

All27 files were read for declaration/assertion/fixture evidence; selected critical cases were inspected more deeply. No file was executed. Literal declaration count285 is a search statistic, not a runtime case count/coverage metric. Excluded verification cases are not assessed even when co-located in a shared test file. Provider/browser mocks and limited two-user races do not replace future workload/device tests.

| Test source | Literal test declarations | Assertions located | Memory Mongo fixture reference |
|---|---:|---|---|
| apps/api/src/account-deletion.test.ts | 8 | Yes | Yes |
| apps/api/src/activities.test.ts | 18 | Yes | Yes |
| apps/api/src/airports.test.ts | 30 | Yes | Yes |
| apps/api/src/chat.test.ts | 10 | Yes | Yes |
| apps/api/src/communities.test.ts | 20 | Yes | Yes |
| apps/api/src/compress-photo.test.ts | 2 | Yes | No; helper/unit or other fixture |
| apps/api/src/database.test.ts | 3 | Yes | Yes |
| apps/api/src/discovery.test.ts | 8 | Yes | Yes |
| apps/api/src/email-policy.test.ts | 3 | Yes | Yes |
| apps/api/src/foundation.test.ts | 7 | Yes | No; helper/unit or other fixture |
| apps/api/src/notifications.test.ts | 4 | Yes | Yes |
| apps/api/src/onboarding.test.ts | 22 | Yes | Yes |
| apps/api/src/photos.test.ts | 5 | Yes | Yes |
| apps/api/src/plan-audience.test.ts | 7 | Yes | Yes |
| apps/api/src/plan-details.test.ts | 3 | Yes | No; helper/unit or other fixture |
| apps/api/src/plan-expiry.test.ts | 1 | Yes | Yes |
| apps/api/src/plan-groups.test.ts | 21 | Yes | Yes |
| apps/api/src/play.test.ts | 18 | Yes | Yes |
| apps/api/src/profile-likes.test.ts | 4 | Yes | Yes |
| apps/api/src/push.test.ts | 10 | Yes | Yes |
| apps/api/src/rate-limits.test.ts | 6 | Yes | Yes |
| apps/api/src/safety-moderation.test.ts | 2 | Yes | Yes |
| apps/api/src/safety.test.ts | 4 | Yes | Yes |
| apps/api/src/social.test.ts | 30 | Yes | Yes |
| apps/api/src/vibe-checks.test.ts | 16 | Yes | Yes |
| apps/api/src/admin/admin.test.ts | 14 | Yes | Yes |
| apps/api/src/admin/environment.test.ts | 9 | Yes | Yes |

Assertions in inspected tests exercise actual response statuses, ownership rejection, DB state/counts and rollback, not merely rendering/snapshot equivalence. Historical fixture failures demonstrate that transaction topology and isolated limiter stores matter. No current branch/line coverage report, mutation score or complete assertion-strength review is available. Untested boundaries identified in the register include member logout refresh replay, direct-message retry IDs, older direct history, large shared-room fan-out, restore drills and physical native behavior.

## Appendix D — Inspected-file manifest

133 unique repository/log files, excluding the supplied attachment and generated reports. “Inspected” includes source excerpts/search and registration/test metadata; it does not mean all lines were proved correct. Repository structure discovery additionally enumerated screen/service/document names beyond this manifest. Paths containing brackets are literal paths.

- `.gitignore`
- `.node-version`
- `.tmp/airport-controls-tests.log`
- `.tmp/compliance-chat-tests.log`
- `.tmp/compliance-group-tests.log`
- `.tmp/compliance-tests.log`
- `apps/admin/next.config.ts`
- `apps/admin/package-lock.json`
- `apps/admin/package.json`
- `apps/admin/scripts/next-production.mjs`
- `apps/admin/src/app/api/admin/[...path]/route.ts`
- `apps/admin/src/components/matching.tsx`
- `apps/admin/src/components/operations.tsx`
- `apps/admin/src/lib/api.ts`
- `apps/admin/tsconfig.json`
- `apps/admin/vercel.json`
- `apps/api/data/india-airports.json`
- `apps/api/package-lock.json`
- `apps/api/package.json`
- `apps/api/src/account-deletion.test.ts`
- `apps/api/src/account-deletion.ts`
- `apps/api/src/activities.test.ts`
- `apps/api/src/activities.ts`
- `apps/api/src/admin/admin.test.ts`
- `apps/api/src/admin/airports.ts`
- `apps/api/src/admin/communities.ts`
- `apps/api/src/admin/environment.test.ts`
- `apps/api/src/admin/environment.ts`
- `apps/api/src/admin/models.ts`
- `apps/api/src/admin/permissions.ts`
- `apps/api/src/admin/play.ts`
- `apps/api/src/admin/router.ts`
- `apps/api/src/admin/security.ts`
- `apps/api/src/admin/social.ts`
- `apps/api/src/airport-demo.ts`
- `apps/api/src/airport-import.ts`
- `apps/api/src/airport-models.ts`
- `apps/api/src/airports.test.ts`
- `apps/api/src/airports.ts`
- `apps/api/src/app.ts`
- `apps/api/src/auth.ts`
- `apps/api/src/chat-storage.ts`
- `apps/api/src/chat.test.ts`
- `apps/api/src/chat.ts`
- `apps/api/src/communities.test.ts`
- `apps/api/src/communities.ts`
- `apps/api/src/community-models.ts`
- `apps/api/src/community-notifications.ts`
- `apps/api/src/community-plans.ts`
- `apps/api/src/community-seed.ts`
- `apps/api/src/community-service.ts`
- `apps/api/src/community-sockets.ts`
- `apps/api/src/compress-photo.test.ts`
- `apps/api/src/compress-photo.ts`
- `apps/api/src/config.ts`
- `apps/api/src/database.test.ts`
- `apps/api/src/discovery.test.ts`
- `apps/api/src/discovery.ts`
- `apps/api/src/email-policy.test.ts`
- `apps/api/src/email.ts`
- `apps/api/src/foundation.test.ts`
- `apps/api/src/index.ts`
- `apps/api/src/models.ts`
- `apps/api/src/notifications.test.ts`
- `apps/api/src/notifications.ts`
- `apps/api/src/onboarding.test.ts`
- `apps/api/src/onboarding.ts`
- `apps/api/src/photos.test.ts`
- `apps/api/src/photos.ts`
- `apps/api/src/plan-audience.test.ts`
- `apps/api/src/plan-details.test.ts`
- `apps/api/src/plan-expiry.test.ts`
- `apps/api/src/plan-group-models.ts`
- `apps/api/src/plan-group-service.ts`
- `apps/api/src/plan-groups.test.ts`
- `apps/api/src/plan-groups.ts`
- `apps/api/src/play-models.ts`
- `apps/api/src/play-sockets.ts`
- `apps/api/src/play.test.ts`
- `apps/api/src/play.ts`
- `apps/api/src/profile-likes.test.ts`
- `apps/api/src/public-policies.ts`
- `apps/api/src/push.test.ts`
- `apps/api/src/push.ts`
- `apps/api/src/rate-limits.test.ts`
- `apps/api/src/rate-limits.ts`
- `apps/api/src/safety-moderation.test.ts`
- `apps/api/src/safety.test.ts`
- `apps/api/src/safety.ts`
- `apps/api/src/social-models.ts`
- `apps/api/src/social-storage.ts`
- `apps/api/src/social.test.ts`
- `apps/api/src/social.ts`
- `apps/api/src/validation.ts`
- `apps/api/src/vibe-checks.test.ts`
- `apps/api/src/vibe-checks.ts`
- `apps/api/tsconfig.json`
- `apps/mobile/AGENTS.md`
- `apps/mobile/app.json`
- `apps/mobile/eas.json`
- `apps/mobile/package-lock.json`
- `apps/mobile/package.json`
- `apps/mobile/src/app/(tabs)/chat.tsx`
- `apps/mobile/src/app/_layout.tsx`
- `apps/mobile/src/app/conversation.tsx`
- `apps/mobile/src/components/AirportLifecycle.tsx`
- `apps/mobile/src/components/DiscoveryCard.tsx`
- `apps/mobile/src/components/ui.tsx`
- `apps/mobile/src/features/AlongHome.tsx`
- `apps/mobile/src/features/Auth.tsx`
- `apps/mobile/src/features/Chat.tsx`
- `apps/mobile/src/features/LiveChat.tsx`
- `apps/mobile/src/features/PlanGroupChat.tsx`
- `apps/mobile/src/features/Settings.tsx`
- `apps/mobile/src/services/account.tsx`
- `apps/mobile/src/services/api.ts`
- `apps/mobile/src/services/apiRequest.ts`
- `apps/mobile/src/services/chat.ts`
- `apps/mobile/src/services/communities.ts`
- `apps/mobile/src/services/pushNotifications.native.tsx`
- `apps/mobile/src/services/pushNotifications.tsx`
- `apps/mobile/src/services/pushNotificationsAndroid.tsx`
- `apps/mobile/tsconfig.json`
- `docs/along-communities.md`
- `docs/deployment.md`
- `docs/google-play-implementation.md`
- `docs/google-play-readiness.md`
- `package-lock.json`
- `package.json`
- `packages/plan-details/package.json`
- `packages/policies/index.js`
- `packages/policies/package.json`
- `render.yaml`

## Appendix E — Report limitations and follow-up evidence

No application change or defect fix is part of this audit. The supplied request forbids executing tests/builds, so the mobile AGENTS.md instruction to run lint/typecheck is intentionally not applied to this documentation-only audit; source remains unchanged. That is an execution-scope choice, not a missing permission request. No current security scanning, external policy verification or infrastructure access occurred. Later testers should record exact artifact hash/environment/date and preserve failing as well as passing output. Reassess scores and the launch decision after findings are addressed and mandatory evidence is obtained.

