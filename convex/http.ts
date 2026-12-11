import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * n8n -> Convex HTTP endpoints.
 * Auth: shared secret in `x-lendloop-secret` header (stored as an n8n
 * credential / env var, never in exported workflow JSON), compared in
 * constant time. Write-backs are idempotent via idempotencyKey.
 */
function authorized(req: Request): boolean {
  const expected = process.env.CONVEX_HTTP_SHARED_SECRET;
  const provided = req.headers.get("x-lendloop-secret") ?? "";
  if (!expected || provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

const http = httpRouter();

http.route({
  path: "/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    if (!authorized(req)) return new Response("Unauthorized", { status: 401 });
    const today = new Date().toISOString().slice(0, 10);
    const loans = await ctx.runQuery(internal.automation.overdueLoans, { today });
    return Response.json({ today, loans });
  }),
});

http.route({
  path: "/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (!authorized(req)) return new Response("Unauthorized", { status: 401 });
    let body: any;
    try { body = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
    const { loanId, status, detail, idempotencyKey } = body ?? {};
    if (!loanId || !idempotencyKey || !["sent", "failed"].includes(status)) {
      return new Response("Missing loanId/status/idempotencyKey", { status: 400 });
    }
    const id = await ctx.runMutation(internal.automation.recordEvent, {
      loanId, kind: "overdue_reminder", status,
      detail: String(detail ?? "Reminder processed by n8n").slice(0, 300),
      idempotencyKey: String(idempotencyKey).slice(0, 200),
    });
    return Response.json({ ok: true, eventId: id });
  }),
});

export default http;
