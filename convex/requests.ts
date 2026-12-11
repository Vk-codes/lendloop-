import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { requireUser } from "./lib/auth";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function scheduleNotification(ctx: any, loanId: string, event: string) {
  // Fire-and-forget from the mutation; the action retries via n8n error
  // workflow visibility and records an automationEvents row either way.
  await ctx.scheduler.runAfter(0, internal.automation.notifyRequestEvent, { loanId, event });
}

export const create = mutation({
  args: {
    toolId: v.id("tools"), startDate: v.string(), endDate: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);
    if (!DATE_RE.test(args.startDate) || !DATE_RE.test(args.endDate)) throw new Error("Dates must be yyyy-mm-dd");
    if (args.endDate < args.startDate) throw new Error("End date is before start date");
    const today = new Date().toISOString().slice(0, 10);
    if (args.startDate < today) throw new Error("Start date is in the past");
    if ((args.message ?? "").length > 300) throw new Error("Message too long (max 300)");
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.paused) throw new Error("Tool is not available to request");
    if (tool.ownerId === borrower._id) throw new Error("You cannot borrow your own tool");
    // Reject overlaps with approved loans for the same tool.
    const existing = await ctx.db.query("borrowRequests")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId)).collect();
    const clash = existing.some((l) => l.status === "approved" &&
      l.startDate <= args.endDate && args.startDate <= l.endDate);
    if (clash) throw new Error("Tool is already booked for part of that range");
    const loanId = await ctx.db.insert("borrowRequests", {
      toolId: args.toolId, borrowerId: borrower._id, ownerId: tool.ownerId,
      startDate: args.startDate, endDate: args.endDate,
      message: args.message?.trim() || undefined, status: "pending",
    });
    await scheduleNotification(ctx, loanId, "request.created");
    return loanId;
  },
});

async function decide(ctx: any, loanId: any, decision: "approved" | "declined") {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  if (!loan) throw new Error("Request not found");
  if (loan.ownerId !== user._id && user.role !== "admin") {
    throw new Error("Only the tool owner can decide on this request");
  }
  if (loan.status !== "pending") throw new Error("Request is no longer pending");
  if (decision === "approved") {
    const existing = await ctx.db.query("borrowRequests")
      .withIndex("by_tool", (q: any) => q.eq("toolId", loan.toolId)).collect();
    const clash = existing.some((l: any) => l._id !== loan._id && l.status === "approved" &&
      l.startDate <= loan.endDate && loan.startDate <= l.endDate);
    if (clash) throw new Error("Another approved loan overlaps these dates");
  }
  await ctx.db.patch(loanId, { status: decision, decidedAt: Date.now() });
  await scheduleNotification(ctx, loanId, `request.${decision}`);
}

export const approve = mutation({
  args: { loanId: v.id("borrowRequests") },
  handler: (ctx, args) => decide(ctx, args.loanId, "approved"),
});
export const decline = mutation({
  args: { loanId: v.id("borrowRequests") },
  handler: (ctx, args) => decide(ctx, args.loanId, "declined"),
});

/** Owner (or admin) marks an approved loan returned. */
export const markReturned = mutation({
  args: { loanId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found");
    if (loan.ownerId !== user._id && user.role !== "admin") {
      throw new Error("Only the tool owner can mark this loan returned");
    }
    if (loan.status !== "approved") throw new Error("Only an approved loan can be returned");
    await ctx.db.patch(args.loanId, { status: "returned", returnedAt: Date.now() });
    await scheduleNotification(ctx, args.loanId, "loan.returned");
  },
});

async function enrich(ctx: any, loans: any[]) {
  return await Promise.all(loans.map(async (loan) => {
    const [tool, borrower, owner, events] = await Promise.all([
      ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId), ctx.db.get(loan.ownerId),
      ctx.db.query("automationEvents").withIndex("by_loan", (q: any) => q.eq("loanId", loan._id)).collect(),
    ]);
    const lastEvent = events.sort((a: any, b: any) => b.createdAt - a.createdAt)[0];
    return {
      ...loan, toolName: tool?.name ?? "(removed)",
      borrowerName: borrower?.displayName ?? "?", ownerName: owner?.displayName ?? "?",
      lastAutomation: lastEvent
        ? { kind: lastEvent.kind, status: lastEvent.status, at: lastEvent.createdAt }
        : null,
    };
  }));
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db.query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id)).collect();
    return enrich(ctx, loans);
  },
});

export const incomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db.query("borrowRequests")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id)).collect();
    return enrich(ctx, loans);
  },
});
