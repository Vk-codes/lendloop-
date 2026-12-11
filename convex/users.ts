import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin, requireUser } from "./lib/auth";

/**
 * Called by the client after sign-in. Role is NEVER taken from the client:
 * new users are always "user". Promote an admin by editing the row in the
 * Convex dashboard (documented in README) or via a Clerk webhook in prod.
 */
export const syncCurrentUser = mutation({
  args: { displayName: v.string(), email: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        displayName: args.displayName.slice(0, 80),
        email: args.email,
      });
      return existing._id;
    }
    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName: args.displayName.slice(0, 80),
      email: args.email,
      role: "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();
  },
});

/** Admin only: mark/unmark a lender as trusted. */
export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await ctx.db.patch(args.userId, { trustedLender: args.trusted });
  },
});

/** Admin only: list users (for the admin view / trusted-lender toggle). */
export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id, displayName: u.displayName, role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export { requireUser };
