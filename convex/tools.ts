import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { assertOwnerOrAdmin, requireAdmin, requireUser } from "./lib/auth";

const CATEGORIES = ["Power tools","Garden","Kitchen","Camping","Cleaning","Automotive","Other"];
const CONDITIONS = ["Like new","Good","Fair","Worn but works"];

function validateTool(name: string, category: string, condition: string, description: string) {
  if (!name.trim() || name.length > 80) throw new Error("Name must be 1-80 characters");
  if (!CATEGORIES.includes(category)) throw new Error("Unknown category");
  if (!CONDITIONS.includes(condition)) throw new Error("Unknown condition");
  if (description.length > 500) throw new Error("Description too long (max 500)");
}

/**
 * PUBLIC, unauthenticated: name + category only. Deliberately returns no
 * owner id/name/email, no description, no availability internals.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").collect();
    return tools.filter((t) => !t.paused).map((t) => ({ name: t.name, category: t.category }));
  },
});

/** Authenticated board: all tools + computed availability + owner display name. */
export const listBoard = query({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const tools = args.category
      ? await ctx.db.query("tools").withIndex("by_category", (q) => q.eq("category", args.category!)).collect()
      : await ctx.db.query("tools").collect();
    const today = new Date().toISOString().slice(0, 10);
    return await Promise.all(tools.map(async (tool) => {
      const owner = await ctx.db.get(tool.ownerId);
      const loans = await ctx.db.query("borrowRequests")
        .withIndex("by_tool", (q) => q.eq("toolId", tool._id)).collect();
      const onLoan = loans.some((l) => l.status === "approved" && l.startDate <= today && today <= l.endDate);
      return {
        ...tool,
        ownerName: owner?.displayName ?? "Neighbor",
        ownerTrusted: owner?.trustedLender ?? false,
        availability: tool.paused ? "Paused" : onLoan ? "On loan" : "Available",
      };
    }));
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).collect();
  },
});

export const create = mutation({
  args: { name: v.string(), category: v.string(), condition: v.string(), description: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    validateTool(args.name, args.category, args.condition, args.description);
    return await ctx.db.insert("tools", {
      ownerId: user._id, name: args.name.trim(), category: args.category,
      condition: args.condition, description: args.description.trim(), paused: false,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"), name: v.string(), category: v.string(),
    condition: v.string(), description: v.string(), paused: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found");
    assertOwnerOrAdmin(user, tool.ownerId);
    validateTool(args.name, args.category, args.condition, args.description);
    await ctx.db.patch(args.toolId, {
      name: args.name.trim(), category: args.category, condition: args.condition,
      description: args.description.trim(), paused: args.paused,
    });
  },
});

/** Owner or admin may remove a listing. Open loans block deletion. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found");
    assertOwnerOrAdmin(user, tool.ownerId);
    const loans = await ctx.db.query("borrowRequests")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId)).collect();
    if (loans.some((l) => l.status === "approved" || l.status === "pending")) {
      throw new Error("Resolve pending/approved loans before removing this listing");
    }
    await ctx.db.delete(args.toolId);
  },
});

/** Admin only: every loan in the system. */
export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("borrowRequests").collect();
    return await Promise.all(loans.map(async (loan) => {
      const [tool, borrower, owner] = await Promise.all([
        ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId), ctx.db.get(loan.ownerId),
      ]);
      return { ...loan, toolName: tool?.name ?? "(removed)",
        borrowerName: borrower?.displayName ?? "?", ownerName: owner?.displayName ?? "?" };
    }));
  },
});
