# Marketing module: foundation (incomplete)

This is an unfinished foundation, not a production-ready marketing or payment module. Do not deploy it as a completed workflow.

The admin page is `/marketing`; access is restricted to existing `admins.manage` administrators. The existing session, origin and CSRF checks apply. Influencers, campaigns and their assignments live in separate MongoDB collections. Changes use MongoDB transactions with the existing audit log. The API requires a MongoDB replica set supporting transactions.

## Implemented administrative API

All paths below are under `/api/v1/admin/marketing` and require `admins.manage`:

- `GET /creators?q=&page=`: search influencer names or usernames; 25 per page.
- `POST /creators`: create an influencer, normalizing the Instagram username.
- `PATCH /creators/:id`: update an influencer; requires a reason.
- `GET /campaigns` and `POST /campaigns`: list and create campaigns.
- `GET /content?collaboration=`, `POST /content`, `POST /performance`: manually maintain content and append-only performance snapshots.
- `POST /content/:id/evidence`, `GET /content/:id/evidence` and `GET /content/:id/evidence/:evidenceId`: upload and access restricted evidence images.
- `GET /settings`, `PATCH /settings`: read and audit changes to stored default values. These defaults do not yet drive tracking or payments.
- `GET /collaborations` and `POST /collaborations`: list and assign creators to campaigns.
- `PATCH /collaborations/:id/status`: guarded lifecycle transitions; confirmation intentionally blocked until frozen commercial terms exist.

Indexes: normalized Instagram username is unique; creator/campaign assignment is unique; status and date indexes support the initial lists.

## Not implemented

Advanced traffic analytics, visitor deduplication, fraud review, QR codes, full campaign editing, influencer editing UI and pagination, commercial agreements, payment calculation integration and settlement, complete settings, full lifecycle UI, exports, budget reconciliation, comprehensive dashboard and end-to-end tests. Do not calculate or approve payments using this foundation. Existing marketing roles do not automatically receive access; only roles already granted `admins.manage` can enter.

No new environment variables or mobile changes were introduced for this foundation. No deployment was performed.

A standalone integer-paise payment calculation function supports fixed, views, clicks and hybrid models with thresholds and caps. It is not connected to any approval, traffic, evidence or settlement workflow and must not be used for payments yet.

## Tracking links

Administrators with `admins.manage` can start a negotiation, confirm and freeze commercial terms, activate a campaign, and create placement-specific links on the Marketing > Links tab. Confirming terms automatically creates the universal link. They can copy, disable and re-enable links. Active links redirect only during the campaign's configured date range; disabled, expired or unavailable links go to `https://stayalong.in/`. Android and iOS use the store URLs already in the website configuration.

The API serves `GET /r/:token`. The website includes a temporary redirect from `/r/*` to `https://along-5tiq.onrender.com/r/:splat` for Cloudflare Pages and Netlify, plus a Vercel redirect. These changes are local and must be deployed separately with the website; confirm the actual host and API hostname before sharing links. This creates an extra redirect and free Render instances may cold start.

Each event retains only the link, collaboration, campaign, creator, placement, coarse device and browser categories, referrer hostname, destination category, bot classification and a TTL expiry based on the saved retention setting. Raw IP addresses and full user-agent or referrer strings are not stored. Counts are raw observations; heuristic bot detection is incomplete. There is no visitor deduplication, fraud review, payable-click calculation, verified acquisition or installation attribution. Do not use these counts for payment. MongoDB's TTL monitor deletes expired events asynchronously, and displayed historical totals decrease as events expire.

Link creation and changes are protected by existing admin sessions, `admins.manage`, CSRF and transactional audit logging. Tokens are random and never recycled. One universal link is allowed per collaboration; additional placement links can be created. QR rendering and download are not implemented.
