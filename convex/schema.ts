import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  projects: defineTable({
    name: v.string(),
    ownerId: v.string(),
    updatedAt: v.number(),
    projectType: v.optional(v.union(v.literal("web"), v.literal("android"))),
    importStatus: v.optional(
      v.union(
        v.literal("importing"),
        v.literal("completed"),
        v.literal("failed"),
      ),
    ),
    exportStatus: v.optional(
      v.union(
        v.literal("exporting"),
        v.literal("completed"),
        v.literal("failed"),
        v.literal("cancelled"),
      ),
    ),
    exportRepoUrl: v.optional(v.string()),
    settings: v.optional(
      v.object({
        installCommand: v.optional(v.string()),
        devCommand: v.optional(v.string()),
      })
    ),
  }).index("by_owner", ["ownerId"]),

  files: defineTable({
    projectId: v.id("projects"),
    parentId: v.optional(v.id("files")),
    name: v.string(),
    type: v.union(v.literal("file"), v.literal("folder")),
    content: v.optional(v.string()), // Text files only
    storageId: v.optional(v.id("_storage")), // Binary files only
    updatedAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_parent", ["parentId"])
    .index("by_project_parent", ["projectId", "parentId"]),

  conversations: defineTable({
    projectId: v.id("projects"),
    title: v.string(),
    updatedAt: v.number(),
  }).index("by_project", ["projectId"]),

  messages: defineTable({
    conversationId: v.id("conversations"),
    projectId: v.id("projects"),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    status: v.optional(
      v.union(
        v.literal("processing"),
        v.literal("completed"),
        v.literal("cancelled")
      )
    ),
  })
    .index("by_conversation", ["conversationId"])
    .index("by_project_status", ["projectId", "status"]),

  androidBuilds: defineTable({
    projectId: v.id("projects"),
    status: v.union(
      v.literal("queued"),
      v.literal("building"),
      v.literal("completed"),
      v.literal("failed"),
      v.literal("cancelled")
    ),
    buildType: v.union(v.literal("debug_apk"), v.literal("release_apk"), v.literal("aab")),
    logs: v.optional(v.string()),
    duration: v.optional(v.number()),
    error: v.optional(v.string()),
    artifactUrl: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    aiAnalysis: v.optional(
      v.object({
        error: v.string(),
        cause: v.string(),
        suggestedFix: v.string(),
        modifiedFiles: v.array(v.string()),
      })
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_project", ["projectId"]),

  androidTemplates: defineTable({
    name: v.string(),
    key: v.string(),
    description: v.string(),
    category: v.string(),
    icon: v.string(),
  }).index("by_key", ["key"]),

  androidConfigurations: defineTable({
    projectId: v.id("projects"),
    packageName: v.string(),
    compileSdkVersion: v.number(),
    targetSdkVersion: v.number(),
    minSdkVersion: v.number(),
    useCompose: v.boolean(),
    useKotlin: v.boolean(),
    updatedAt: v.number(),
  }).index("by_project", ["projectId"]),

  androidArtifacts: defineTable({
    projectId: v.id("projects"),
    buildId: v.id("androidBuilds"),
    name: v.string(),
    type: v.union(v.literal("apk"), v.literal("aab")),
    storageId: v.id("_storage"),
    url: v.string(),
    createdAt: v.number(),
  }).index("by_project", ["projectId"]),

  androidEmulatorSessions: defineTable({
    userId: v.string(),
    projectId: v.id("projects"),
    sessionId: v.string(),
    emulatorType: v.string(),
    androidVersion: v.string(),
    status: v.union(
      v.literal("starting"),
      v.literal("booting"),
      v.literal("running"),
      v.literal("stopped"),
      v.literal("failed")
    ),
    websocketUrl: v.string(),
    createdAt: v.number(),
    lastActiveAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_project_status", ["projectId", "status"]),

  androidEmulatorLogs: defineTable({
    projectId: v.id("projects"),
    sessionId: v.string(),
    timestamp: v.number(),
    level: v.union(
      v.literal("verbose"),
      v.literal("debug"),
      v.literal("info"),
      v.literal("warning"),
      v.literal("error")
    ),
    tag: v.string(),
    message: v.string(),
  }).index("by_session", ["sessionId"]),

  androidDevices: defineTable({
    userId: v.string(),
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
    lastConnectedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_device", ["deviceId"]),

  deviceLogs: defineTable({
    deviceId: v.string(),
    timestamp: v.number(),
    level: v.union(
      v.literal("verbose"),
      v.literal("debug"),
      v.literal("info"),
      v.literal("warning"),
      v.literal("error")
    ),
    tag: v.string(),
    message: v.string(),
  }).index("by_device", ["deviceId"]),
});