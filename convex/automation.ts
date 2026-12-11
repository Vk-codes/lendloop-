import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";

/**
 * Convex -> n8n request-event webhook.
 * Payload is data-minimized: ids, tool name, dates, status, and only the
 * recipient's display name + email (needed to notify). No message body,
 * no other users' data. Signed with HMAC-SHA256 over the raw JSON body;
 * header: x-lendloop-signature: sha256=<hex>.
 */
export const notifyRequestEvent = internalAction({
  args: { loanId: v.id("borrowRequests"), event: v.string() },
  handler: async (ctx, args) => {
    const payload = await ctx.runQuery(internal.automation.buildPayload, args);
    if (!payload) return;
    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    const idempotencyKey = `${args.loanId}:${args.event}`;
    if (!url || !secret) {
      await ctx.runMutation(internal.automation.recordEvent, {
        loanId: args.loanId, kind: "request_notification", status: "failed",
        detail: "N8N_WEBHOOK_URL / N8N_WEBHOOK_SECRET not configured", idempotencyKey,
      });
      return;
    }
    const body = JSON.stringify({ ...payload, idempotencyKey });
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
    const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-lendloop-signature": `sha256=${hex}` },
        body,
      });
      await ctx.runMutation(internal.automation.recordEvent, {
        loanId: args.loanId, kind: "request_notification",
        status: res.ok ? "sent" : "failed",
        detail: `n8n webhook responded ${res.status}`, idempotencyKey,
      });
    } catch (err) {
      await ctx.runMutation(internal.automation.recordEvent, {
        loanId: args.loanId, kind: "request_notification", status: "failed",
        detail: `Webhook delivery error: ${String(err).slice(0, 200)}`, idempotencyKey,
      });
    }
  },
});

export const buildPayload = internalQuery({
  args: { loanId: v.id("borrowRequests"), event: v.string() },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return null;
    const [tool, borrower, owner] = await Promise.all([
      ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId), ctx.db.get(loan.ownerId),
    ]);
    // Notify the owner about new requests; notify the borrower about decisions.
    const recipient = args.event === "request.created" ? owner : borrower;
    return {
      event: args.event, loanId: loan._id, toolName: tool?.name ?? "(removed)",
      startDate: loan.startDate, endDate: loan.endDate, status: loan.status,
      recipientName: recipient?.displayName ?? "Neighbor",
      recipientEmail: recipient?.email ?? null,
    };
  },
});

/** Idempotent: same key = no duplicate row, returns existing id. */
export const recordEvent = internalMutation({
  args: {
    loanId: v.id("borrowRequests"),
    kind: v.union(v.literal("request_notification"), v.literal("overdue_reminder")),
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.string(), idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("automationEvents")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert("automationEvents", { ...args, createdAt: Date.now() });
  },
});

/** Overdue = approved and endDate before today. Used by the HTTP endpoint. */
export const overdueLoans = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const loans = await ctx.db.query("borrowRequests")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", args.today))
      .collect();
    return await Promise.all(loans.map(async (loan) => {
      const [tool, borrower] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId)]);
      return {
        loanId: loan._id, toolName: tool?.name ?? "(removed)",
        borrowerName: borrower?.displayName ?? "Neighbor",
        borrowerEmail: borrower?.email ?? null,
        startDate: loan.startDate, endDate: loan.endDate,
      };
    }));
  },
});
