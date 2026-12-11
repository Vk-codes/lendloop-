# Security & privacy notes — LendLoop

## Implemented

1. **Server-side authorization, always.** Every Convex query/mutation
   resolves the Clerk JWT identity to a `users` row and checks role +
   ownership before reading or writing (`convex/lib/auth.ts`). Hiding a
   button in React is never the control: a `user` calling the API directly
   still cannot edit another neighbor's listing, decide on requests for
   tools they don't own, list all loans, or grant Trusted Lender — those
   throw in Convex. Role is assigned server-side (`"user"` on signup);
   the client cannot self-promote.
2. **Data minimization on the public surface.** The unauthenticated query
   returns tool **name + category only** — no owner id/name/email, no
   description, no loan data. Owner display names appear only to
   signed-in users; email addresses are never returned by any client query
   (stored solely to address notifications).
3. **Minimized, signed automation payloads.** Convex → n8n webhooks carry
   only event, loan id, tool name, dates, status, and the single
   recipient's name/email — not the borrower's message or any other user's
   data. Payloads are HMAC-SHA256 signed (`x-lendloop-signature`) with a
   shared secret from environment variables; the n8n workflow verifies
   with a constant-time compare before acting.
4. **Authenticated write-backs, idempotent by design.** n8n → Convex HTTP
   endpoints require a shared-secret header (constant-time compared).
   Reminder write-backs carry an `idempotencyKey` (`loanId:overdue:date`);
   Convex stores one `automationEvents` row per key, so n8n retries or a
   double-run cannot create duplicate reminders/records.
5. **Secrets stay out of code and exports.** All keys/secrets come from
   `.env.local`, Convex dashboard env vars, n8n env/credentials. Exported
   workflow JSON contains only `{{ $env.… }}` expressions. `.env*` is
   gitignored; `.env.example` documents names with placeholder values.
6. **Input validation in the backend.** Name/description/message length
   caps, category/condition allowlists, strict `yyyy-mm-dd` dates, no
   past start dates, end ≥ start, no borrowing your own tool, and
   double-booking overlap checks on both request creation and approval.
7. **Failure visibility.** Webhook delivery outcomes are recorded in
   `automationEvents` (sent/failed + reason) and surfaced on each loan in
   the UI; n8n HTTP nodes retry with backoff and an error-trigger workflow
   logs/alerts failures instead of failing silently.

## Healthcare-context note (for the application email)

In a healthcare setting I would apply the same pattern more strictly:
least-privilege, role-based access enforced server-side on every function;
data minimization so integrations receive only the fields they need (never
full records "just in case"); signed, authenticated webhooks with replay
protection; idempotent write-backs; audit trails for access to sensitive
records; and secrets in a managed vault with rotation. Concretely, for a
clinician-facing system I'd keep PHI out of automation payloads entirely —
send an opaque record id + event type and let the receiving system fetch
details through an authorized API — so a compromised workflow or log can
never leak patient data.
