import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { verifyAuth } from "./auth";
import { Id } from "./_generated/dataModel";

const validateInternalKey = (key: string) => {
  const internalKey = process.env.CONVEX_INTERNAL_KEY;
  if (!internalKey) {
    throw new Error("CONVEX_INTERNAL_KEY is not configured");
  }
  if (key !== internalKey) {
    throw new Error("Invalid internal key");
  }
};

// Query to get the active emulator session for a project
export const getEmulatorSession = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    // Return the latest session created for this project
    return await ctx.db
      .query("androidEmulatorSessions")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .first();
  },
});

// Mutation to create a new emulator session (user-facing)
export const createEmulatorSession = mutation({
  args: {
    projectId: v.id("projects"),
    emulatorType: v.string(),
    androidVersion: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    // Deactivate any existing running/starting session
    const existing = await ctx.db
      .query("androidEmulatorSessions")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    for (const sess of existing) {
      if (sess.status !== "stopped" && sess.status !== "failed") {
        await ctx.db.patch(sess._id, {
          status: "stopped",
          lastActiveAt: Date.now(),
        });
      }
    }

    const sessionId = crypto.randomUUID();
    
    // Default mock signaling WebSocket URL
    const websocketUrl = `wss://cheerful-skylark-183.convex.site/api/emulator/stream?session=${sessionId}`;

    const id = await ctx.db.insert("androidEmulatorSessions", {
      userId: identity.subject,
      projectId: args.projectId,
      sessionId,
      emulatorType: args.emulatorType,
      androidVersion: args.androidVersion,
      status: "starting",
      websocketUrl,
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    });

    return { id, sessionId };
  },
});

// Mutation to update emulator status (dual auth: user-session or internal-key)
export const updateEmulatorStatus = mutation({
  args: {
    internalKey: v.optional(v.string()),
    sessionId: v.string(),
    status: v.union(
      v.literal("starting"),
      v.literal("booting"),
      v.literal("running"),
      v.literal("stopped"),
      v.literal("failed")
    ),
    websocketUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Determine auth type
    if (args.internalKey) {
      validateInternalKey(args.internalKey);
    } else {
      await verifyAuth(ctx);
    }

    const session = await ctx.db
      .query("androidEmulatorSessions")
      .filter((q) => q.eq(q.field("sessionId"), args.sessionId))
      .unique();

    if (!session) throw new Error("Session not found");

    const patch: Partial<typeof session> = {
      status: args.status,
      lastActiveAt: Date.now(),
    };

    if (args.websocketUrl !== undefined) {
      patch.websocketUrl = args.websocketUrl;
    }

    await ctx.db.patch(session._id, patch);

    return session._id;
  },
});

// Query to get Logcat logs for a session
export const getEmulatorLogs = query({
  args: {
    projectId: v.id("projects"),
    sessionId: v.string(),
    minLevel: v.optional(v.string()), // "verbose" | "debug" | "info" | "warning" | "error"
    searchQuery: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    let logs = await ctx.db
      .query("androidEmulatorLogs")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .order("asc")
      .collect();

    // Map log levels to values for comparison
    const levelsMap: { [key: string]: number } = {
      verbose: 0,
      debug: 1,
      info: 2,
      warning: 3,
      error: 4,
    };

    const targetLevelValue = args.minLevel ? (levelsMap[args.minLevel] ?? 0) : 0;

    if (args.minLevel || args.searchQuery) {
      logs = logs.filter((log) => {
        const levelVal = levelsMap[log.level] ?? 0;
        if (levelVal < targetLevelValue) return false;

        if (args.searchQuery) {
          const queryLower = args.searchQuery.toLowerCase();
          const matchTag = log.tag.toLowerCase().includes(queryLower);
          const matchMsg = log.message.toLowerCase().includes(queryLower);
          if (!matchTag && !matchMsg) return false;
        }

        return true;
      });
    }

    return logs;
  },
});

// Mutation to append new Logcat logs (internal-key secured)
export const appendEmulatorLogs = mutation({
  args: {
    internalKey: v.string(),
    projectId: v.id("projects"),
    sessionId: v.string(),
    level: v.union(
      v.literal("verbose"),
      v.literal("debug"),
      v.literal("info"),
      v.literal("warning"),
      v.literal("error")
    ),
    tag: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    validateInternalKey(args.internalKey);

    await ctx.db.insert("androidEmulatorLogs", {
      projectId: args.projectId,
      sessionId: args.sessionId,
      timestamp: Date.now(),
      level: args.level,
      tag: args.tag,
      message: args.message,
    });
  },
});

// Mutation to clear all Logcat logs for a session
export const clearEmulatorLogs = mutation({
  args: {
    projectId: v.id("projects"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    const logs = await ctx.db
      .query("androidEmulatorLogs")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .collect();

    for (const log of logs) {
      await ctx.db.delete(log._id);
    }

    return { success: true };
  },
});
