import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { verifyAuth } from "./auth";

const validateInternalKey = (key: string) => {
  const internalKey = process.env.CONVEX_INTERNAL_KEY;
  if (!internalKey) {
    throw new Error("CONVEX_INTERNAL_KEY is not configured");
  }
  if (key !== internalKey) {
    throw new Error("Invalid internal key");
  }
};

// Query to get all devices connected by the authenticated user
export const getDevices = query({
  args: {},
  handler: async (ctx) => {
    const identity = await verifyAuth(ctx);
    return await ctx.db
      .query("androidDevices")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();
  },
});

// Mutation to upsert a connected device
export const upsertDevice = mutation({
  args: {
    deviceId: v.string(),
    deviceName: v.string(),
    manufacturer: v.string(),
    model: v.string(),
    androidVersion: v.string(),
    connectionStatus: v.union(
      v.literal("connected"),
      v.literal("disconnected"),
      v.literal("unauthorized")
    ),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);

    const existing = await ctx.db
      .query("androidDevices")
      .withIndex("by_device", (q) => q.eq("deviceId", args.deviceId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        connectionStatus: args.connectionStatus,
        deviceName: args.deviceName,
        manufacturer: args.manufacturer,
        model: args.model,
        androidVersion: args.androidVersion,
        lastConnectedAt: Date.now(),
      });
      return existing._id;
    } else {
      const id = await ctx.db.insert("androidDevices", {
        userId: identity.subject,
        deviceId: args.deviceId,
        deviceName: args.deviceName,
        manufacturer: args.manufacturer,
        model: args.model,
        androidVersion: args.androidVersion,
        connectionStatus: args.connectionStatus,
        lastConnectedAt: Date.now(),
      });
      return id;
    }
  },
});

// Mutation to update device connection status (support dual auth for local/Inngest sync)
export const updateDeviceStatus = mutation({
  args: {
    deviceId: v.string(),
    connectionStatus: v.union(
      v.literal("connected"),
      v.literal("disconnected"),
      v.literal("unauthorized")
    ),
    internalKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.internalKey) {
      validateInternalKey(args.internalKey);
    } else {
      await verifyAuth(ctx);
    }

    const device = await ctx.db
      .query("androidDevices")
      .withIndex("by_device", (q) => q.eq("deviceId", args.deviceId))
      .unique();

    if (!device) throw new Error("Device not found");

    await ctx.db.patch(device._id, {
      connectionStatus: args.connectionStatus,
      lastConnectedAt: Date.now(),
    });

    return device._id;
  },
});

// Query to get Logcat logs for a physical device
export const getDeviceLogs = query({
  args: {
    deviceId: v.optional(v.string()),
    minLevel: v.optional(v.string()),
    searchQuery: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);

    // If no deviceId provided, return empty list instead of throwing.
    if (!args.deviceId) return [];

    // Verify user owns device. If the device is not registered yet, return empty logs.
    const device = await ctx.db
      .query("androidDevices")
      .withIndex("by_device", (q) => q.eq("deviceId", args.deviceId as string))
      .unique();

    if (!device) return [];
    if (device.userId !== identity.subject) throw new Error("Unauthorized");

    let logs = await ctx.db
      .query("deviceLogs")
      .withIndex("by_device", (q) => q.eq("deviceId", args.deviceId as string))
      .order("asc")
      .collect();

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

// Mutation to append a new Logcat line for a physical device
export const appendDeviceLog = mutation({
  args: {
    deviceId: v.string(),
    level: v.union(
      v.literal("verbose"),
      v.literal("debug"),
      v.literal("info"),
      v.literal("warning"),
      v.literal("error")
    ),
    tag: v.string(),
    message: v.string(),
    internalKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.internalKey) {
      validateInternalKey(args.internalKey);
    } else {
      await verifyAuth(ctx);
    }

    await ctx.db.insert("deviceLogs", {
      deviceId: args.deviceId,
      timestamp: Date.now(),
      level: args.level,
      tag: args.tag,
      message: args.message,
    });
  },
});

// Mutation to clear physical device logs
export const clearDeviceLogs = mutation({
  args: {
    deviceId: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);

    const device = await ctx.db
      .query("androidDevices")
      .withIndex("by_device", (q) => q.eq("deviceId", args.deviceId))
      .unique();

    if (!device) throw new Error("Device not found");
    if (device.userId !== identity.subject) throw new Error("Unauthorized");

    const logs = await ctx.db
      .query("deviceLogs")
      .withIndex("by_device", (q) => q.eq("deviceId", args.deviceId))
      .collect();

    for (const log of logs) {
      await ctx.db.delete(log._id);
    }

    return { success: true };
  },
});
