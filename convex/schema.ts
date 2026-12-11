import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    // Email is stored only to address notifications; never exposed publicly.
    email: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
  }).index("by_clerk_id", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
    // Derived availability is computed from approved loans; this flag lets an
    // owner pause a listing without deleting it.
    paused: v.boolean(),
  }).index("by_owner", ["ownerId"]).index("by_category", ["category"]),

  borrowRequests: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    ownerId: v.id("users"), // denormalized for authorization + inbox queries
    startDate: v.string(), // ISO yyyy-mm-dd
    endDate: v.string(),
    message: v.optional(v.string()),
    status: v.union(
      v.literal("pending"), v.literal("approved"), v.literal("declined"),
      v.literal("returned"), v.literal("cancelled"),
    ),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_tool", ["toolId"])
    .index("by_status_end", ["status", "endDate"]),

  // One row per automation event; idempotencyKey makes n8n retries safe.
  automationEvents: defineTable({
    loanId: v.id("borrowRequests"),
    kind: v.union(v.literal("request_notification"), v.literal("overdue_reminder")),
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.string(),
    idempotencyKey: v.string(),
    createdAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_idempotency_key", ["idempotencyKey"]),
});
