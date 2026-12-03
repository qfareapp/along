# Along email OTP login

Implemented 24 November 2026. **Email OTP is the default for both signup and sign-in.** New users verify their email, enter their name and adult date of birth, accept the Terms and Community Guidelines, then complete Along's existing setup. Existing active members sign into their current account and open their profile; unfinished setup resumes first. Password sign-in remains an optional fallback for existing members. Admin accounts use the separate admin login. Existing backend password registration remains compatible with older clients.

## Member flow

Both welcome-page entry points open **Continue with email**. Enter an email, request a code and enter its six digits. For an existing account, verification creates Along's normal revocable access/refresh session. Completed accounts open the Profile tab; other accounts resume onboarding. For a new email, verification returns only a limited, single-use setup grant held in screen memory. It is not an access token. Name, adulthood and explicit consent must pass server validation before the account, profile and session are created together. New accounts always start the existing setup and never reuse another account's saved onboarding draft.

New and active member emails receive a code. Suspended/deleted and admin addresses receive the same generic request response without an email. An active legacy account with an unverified email can prove ownership using OTP and retain its account ID. On that first verification, the account is marked verified, its former password is replaced with a random secret and earlier sessions/recovery challenges are revoked, preventing someone who registered another person's email from retaining password access. Verified accounts keep their existing passwords and other sessions. No production setting was changed by this task.

## Backend configuration

Uses the existing Nodemailer/Brevo SMTP transport. In the API hosting environment, configure:

```dotenv
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525
SMTP_USER=the_login_displayed_in_Brevo
SMTP_PASS=your_private_Brevo_SMTP_key
EMAIL_FROM=Along <your_verified_sender_address>
```

`SMTP_URL`, if present, takes precedence over these separate fields. Never put SMTP credentials in `EXPO_PUBLIC_*`, the APK or Git. The SMTP login and sender address can differ. Port 2525 is a candidate for Render Free because its documented blocked SMTP ports include 25/465/587; connectivity must be tested on the actual service. This task does not verify live credentials, sender activation or delivery. If SMTP connectivity fails, an HTTPS delivery integration is separate work; merely setting a Brevo API key will not activate an HTTPS sender in this implementation.

The API needs its existing stable `JWT_SECRET` and a MongoDB deployment supporting transactions. Startup waits for the login-challenge indexes before reporting readiness. Deploy the API before distributing the updated Android client. No deployment, Git push or signed APK is included in this implementation task.

## Endpoints and controls

- `POST /api/v1/auth/otp/request` with `{ "email": "member@example.com" }` returns an opaque `requestId`, expiry of 300 seconds and resend delay of 60 seconds. It never returns the code. The response is sent before SMTP delivery; a 200 is acknowledgement of the request, not proof the message reached an inbox. Check Brevo transactional logs and the coarse `email_login_delivery_failed` backend event when diagnosing delivery failures.
- `POST /api/v1/auth/otp/verify` with `{ "requestId": "...", "code": "123456" }` returns the normal member-session envelope with `isNewUser:false` for existing members. New emails receive `{ isNewUser:true, signupToken, expiresIn:900 }` without a session.
- `POST /api/v1/auth/otp/register` accepts `{ signupToken, name, birthDate:"YYYY-MM-DD", acceptTerms:true, acceptGuidelines:true }` and returns a member session with `isNewUser:true`. The grant expires after 15 minutes, works once and is invalidated by a new OTP request. Closing/reloading the signup screen loses the grant; request a fresh OTP. No password input is required.
- Codes use cryptographically random six-digit values, purpose-separated HMAC hashes, a five-minute expiry and a maximum of five verification attempts per challenge. Request identifiers bind codes to the requesting app flow. Resending invalidates the previous request/code.
- Email-level cooldown and five-request/hour quota are persisted atomically in MongoDB, including for unknown addresses. IP limits are three requests/minute and 20 verification attempts/15 minutes, in addition to existing application limits. Clients cannot clear the email quota by restarting an API instance.
- Code consumption and session creation (or setup-grant issuance) share a transaction. Registration consumes the grant, creates the account/profile with consent and issues the session in a separate transaction. Concurrent submissions create at most one account/session; failures roll back completely and allow a retry. Existing sessions on other devices remain valid after an ordinary verified-member OTP sign-in.
- Password reset invalidates outstanding login challenges. Account deletion removes the member's login challenges. Account status and admin role are checked again during verification; legacy unverified email ownership is handled as described above.
- Short-lived challenge/quota records expire through a one-hour MongoDB TTL index, whose deletion is asynchronous. The API independently enforces code and setup-grant expiry. Records include a private email field to deliver messages and complete new-account registration, plus keyed address/code/grant hashes and counters. Codes, credentials and recipient addresses are not logged by these new routes. Existing provider/infrastructure logs are separate.

SMTP delivery is best effort after the HTTP acknowledgement and is not a durable email queue. A failed send invalidates its challenge when the database is available; members can resend after the cooldown or use password sign-in. Multi-instance IP limiter coordination, large-scale OTP abuse testing and delivery-provider monitoring are outside the local validation scope.

## Validation

Validation completed locally:

- API typecheck and build passed.
- **63 targeted API regression tests passed, zero failures**, including 17 email-login/signup tests plus account deletion, registration/session, onboarding, password recovery and earlier remediation checks. Cases include age/consent, token expiry/replay, resend invalidation, concurrent signup, transaction rollback and claiming legacy unverified accounts. This task did not rerun the entire previous 315-test suite or repeat the earlier load test.
- Mobile typecheck and Expo lint passed. Web export and Android Hermes bundle export passed. An export is not a signed installable APK.
- Eight intercepted browser scenarios passed in `tools/email-otp-browser-qa.mjs`: new-user setup, existing-user profile routing, unfinished setup and password fallback at **390px and 820px**. OTP cases cover invalid email, unavailable delivery configuration, resend cooldown, invalid code and consent. Password recovery also passed at both widths. Local logs: `.tmp/email-otp-unified-browser.log`, `.tmp/email-otp-unified-recovery-browser.log`, `.tmp/email-otp-unified-web.log` and `.tmp/email-otp-unified-android.log`.
- The initial broader regression run exposed four chat-fixture failures because the fixtures did not set verified email status. Correcting the test members to `emailVerified: true` made the final 57-test run pass without weakening production eligibility checks.

Automated API tests use a disposable replica set and fake SMTP. Browser checks intercept every external request. They never send real OTP messages. Live provider delivery and native device behavior remain unverified.

An optional proposal to raise IP limits for shared networks was rejected by automatic approval review because it would broaden abuse exposure. That change was not applied; the original 3-request/minute and 20-verification/15-minute IP limits remain.

Run the focused API tests from `apps/api` with `node --import tsx --test --test-concurrency=1 src/email-login.test.ts`. The browser harness is `tools/email-otp-browser-qa.mjs`, run against a locally exported mobile web build with `OTP_QA_ORIGIN` set to that loopback preview.

Before public rollout, verify real Brevo delivery with an eligible test account and test Android background/resume, clipboard entry, expiry, resend and password fallback on a device. Keep a verified sender in Brevo even if it uses a Gmail address during initial testing; a branded authenticated domain can be added later.
