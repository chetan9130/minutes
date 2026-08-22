import type { GenericId } from "convex/values";

export type Id<TableName extends string> = GenericId<TableName>;
export type ProjectId = Id<"projects">;
export type AndroidBuildId = Id<"androidBuilds">;
export type StorageId = Id<"_storage">;

export type AndroidBuildType = "debug_apk" | "release_apk" | "aab";
export type AndroidBuildStatus = "queued" | "building" | "completed" | "failed" | "cancelled";
