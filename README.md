# LendLoop — neighborhood tool-lending board

**Borrow what you need. Lend what you don't.**

Neighbors list tools they're willing to lend, request to borrow from each
other for a date range, and get automated notifications/reminders via n8n.

## Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router) + TypeScript |
| Auth | Clerk |
| Data + backend logic | Convex (queries, mutations, actions, HTTP endpoints, scheduler) |
| Automation | n8n (self-hosted via Docker, or n8n Cloud) |

## What it does

- **Public page** (`/`): read-only list of available tools — **name and
  category only, no owner details** — plus a "Sign in to lend or borrow"
  button wired to Clerk.
- **Signed-in users** can list a tool (name, category, condition, short
  description), request to borrow for a date range, approve/decline
  requests on their own tools, and mark loans returned.
- **Views**: tool board (all tools with availability, filterable by
  category), *My listings*, *My requests*, *Incoming requests*. Each loan
  shows its latest automation activity (e.g. "overdue reminder sent 2 days
  ago").
- **Roles**: `user` (own listings/requests only) and `admin` (remove any
  listing, view all loans, mark a lender as *Trusted Lender*). Enforced in
  Convex functions, not just hidden in the UI.
- **Automation** (n8n, exported JSON in [`n8n/`](./n8n)):
  1. *Request notifications* — Convex calls an n8n webhook when a borrow
     request is created/approved/declined/returned; payload is HMAC-signed
     and data-minimized; the workflow verifies the signature, then notifies
     the relevant user (mock log node — swap in email/Slack/Discord).
  2. *Overdue reminders* — daily schedule fetches overdue loans from a
     Convex HTTP endpoint, sends a reminder per borrower (mock), and writes
     reminder status back to Convex **idempotently**.
  3. *Error handler* — error-trigger workflow so failed runs are logged /
     alerted, never silent. HTTP nodes retry (3 tries, backoff).

## Architecture

```
Browser ── Clerk session ──► Next.js (App Router)
   │                              │  Convex React client + Clerk JWT
   │                              ▼
   └──────────────────────► Convex
                              ├─ queries/mutations (RBAC + ownership checks)
                              ├─ scheduler ─► action ──HMAC-signed webhook──► n8n ─► notify user
                              └─ HTTP endpoints ◄── shared-secret header ── n8n (daily overdue job)
                                                     └─ idempotent write-back ─► automationEvents
```

Data model (`convex/schema.ts`): `users` (Clerk id, display name, email for
notifications, role, trustedLender), `tools`, `borrowRequests` (one row per
request/loan with status lifecycle `pending → approved/declined →
returned`), `automationEvents` (one row per notification/reminder, unique
`idempotencyKey`).

Key files:

- `convex/tools.ts` — public list (minimized), board, CRUD with
  owner-or-admin checks, admin all-loans view.
- `convex/requests.ts` — create/approve/decline/return with overlap
  (double-booking) checks; schedules the n8n notification.
- `convex/automation.ts` — builds the minimized payload, HMAC-signs and
  POSTs to n8n, records outcome; overdue-loan query; idempotent event log.
- `convex/http.ts` — n8n-facing endpoints (`GET /overdue-loans`,
  `POST /reminder-status`), shared-secret auth, constant-time compare.
- `convex/lib/auth.ts` — identity → user row, `requireUser`/`requireAdmin`.
- `components/Dashboard.tsx` — board/listings/requests/incoming/admin UI.
- `middleware.ts` — Clerk protects `/dashboard`.

## Local setup

Prerequisites: Node 20+, a free Clerk account, a free Convex account, Docker
(for n8n).

1. **Install**
   ```bash
   npm install
   cp .env.example .env.local
   ```
2. **Clerk**: create an application at dashboard.clerk.com. Copy the
   publishable + secret keys into `.env.local`.
3. **Clerk → Convex JWT**: in Clerk, create a JWT template named `convex`
   (Clerk dashboard → JWT Templates → Convex preset). Note your issuer
   domain (`https://<instance>.clerk.accounts.dev`).
4. **Convex**:
   ```bash
   npx convex dev        # creates deployment, writes NEXT_PUBLIC_CONVEX_URL
   ```
   In the Convex dashboard (Settings → Environment Variables) set:
   `CLERK_JWT_ISSUER_DOMAIN`, `N8N_WEBHOOK_URL`,
   `N8N_WEBHOOK_SECRET`, `CONVEX_HTTP_SHARED_SECRET`.
   Generate secrets with `openssl rand -hex 32`.
5. **n8n**:
   ```bash
   # put N8N_ENCRYPTION_KEY, N8N_WEBHOOK_SECRET,
   # CONVEX_HTTP_SHARED_SECRET, CONVEX_SITE_URL in .env
   docker compose up -d          # http://localhost:5678
   ```
   Import the three JSON files from `n8n/` (Workflows → Import from file),
   in order: error handler first, then set it as the **Error Workflow** in
   the other two workflows' settings, then activate all three. Copy the
   production webhook URL of workflow 01 into Convex's `N8N_WEBHOOK_URL`.
   For local Convex→n8n calls, expose n8n with a tunnel (e.g. ngrok) or run
   Convex against a reachable URL; `localhost` inside Convex cloud cannot
   reach your laptop.
6. **Run the app**
   ```bash
   npm run dev           # http://localhost:3000
   ```
7. **Make yourself admin**: sign in once (creates your `users` row), then
   in the Convex dashboard → Data → `users`, set your row's `role` to
   `"admin"`. Role is never accepted from the client.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Clerk frontend key |
| `CLERK_SECRET_KEY` | `.env.local` | Clerk backend key (server only) |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Convex deployment URL |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex dashboard | Verify Clerk JWTs in Convex |
| `N8N_WEBHOOK_URL` | Convex dashboard | Workflow 01 webhook URL |
| `N8N_WEBHOOK_SECRET` | Convex + n8n env | HMAC signing/verification (both directions of trust for workflow 01) |
| `CONVEX_HTTP_SHARED_SECRET` | Convex + n8n env | Auth for n8n → Convex HTTP endpoints |
| `CONVEX_SITE_URL` | n8n env | Base URL for Convex HTTP endpoints (`*.convex.site`) |
| `N8N_ENCRYPTION_KEY` | docker `.env` | Encrypts n8n credentials at rest |

No secrets are committed; exported workflow JSON references env vars /
credentials only.

## Security & data-minimization decisions

See [SECURITY.md](./SECURITY.md). Highlights: public query returns
name+category only; every mutation re-checks identity, role and ownership
server-side; webhook payloads carry only the fields the notification needs
and are HMAC-signed; n8n→Convex calls require a shared secret; write-backs
are idempotent; input is validated (lengths, category/condition allowlists,
date sanity, overlap checks) in Convex, not just in forms.

## What I would change for production

- **Real notifications**: replace mock log nodes with email (SES/Resend) or
  Slack, with per-user notification preferences and unsubscribe handling.
- **Auth hardening**: Clerk webhook to sync users/roles (instead of
  client-triggered sync + manual admin promotion), session/device policies,
  and audit log of admin actions (listing removals, trusted-lender grants).
- **Webhook robustness**: verify HMAC over the *raw* request body in n8n
  (the exported workflow re-stringifies the parsed JSON — key order is
  preserved in practice, but raw-body verification is the correct
  production approach), add timestamp + replay window, and a dead-letter /
  retry queue with alerting on repeated delivery failure.
- **Secrets**: move shared secrets to a secrets manager with rotation;
  per-environment credentials; n8n behind HTTPS with its own auth/SSO.
- **Data protection**: encryption at rest is provided by Convex/Clerk;
  add data-retention/deletion flow (account deletion cascades), export of a
  user's data, and a privacy notice. Minimize stored email; consider
  notifying via Clerk/user id lookup instead of storing addresses.
- **Abuse & scale**: rate-limit request creation, pagination on board/admin
  lists, indexes already in place for owner/borrower/status queries,
  image uploads via signed URLs with content-type/size checks if tool
  photos are added.
- **Observability**: structured logs + error tracking (Sentry), uptime and
  n8n execution alerts, dashboards for reminder delivery rates.
- **Testing/CI**: unit tests for Convex authorization rules and overlap
  logic, contract test for the webhook signature, CI typecheck/lint/build,
  preview deployments per PR.
- **UX**: calendar view of availability, photo uploads, search, distance /
  neighborhood scoping, in-app messaging instead of exposing contact info.

## Notes / limitations of this take-home build

- Notification nodes are mocks (console log) as allowed by the brief;
  swapping in email/Slack is a node replacement, the contracts stay.
- Availability is computed from approved loans covering today; requesting a
  future range that overlaps an approved loan is rejected.
- Not yet deployed against live Clerk/Convex/n8n accounts — see setup above.
