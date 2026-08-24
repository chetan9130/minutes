import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { verifyAuth } from "./auth";
export const create = mutation({
    args: {
        name: v.string(),
        projectType: v.optional(v.union(v.literal("web"), v.literal("android"))),
    },
    handler: async (ctx, args) => {
        const identity = await verifyAuth(ctx);

        const projectId = await ctx.db.insert("projects", {
            name: args.name,
            ownerId: identity.subject,
            updatedAt: Date.now(),
            projectType: args.projectType ?? "web",
        });
        return projectId;
    },
});

export const getPartial = query({
    args: {
        limit: v.number(),
    },
    handler: async (ctx, args) => {
        const identity = await ctx.auth.getUserIdentity();

        if (!identity) {
            return await ctx.db.query("projects")
                .order("desc")
                .take(args.limit);
        }

        return await ctx.db.query("projects")
            .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
            .order("desc")
            .take(args.limit);

    },
});

export const get = query({
    args: {},
    handler: async (ctx) => {
        const identity = await ctx.auth.getUserIdentity();

        if (!identity) {
            return await ctx.db.query("projects")
                .order("desc")
                .collect();
        }

        return await ctx.db.query("projects")
            .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
            .order("desc")
            .collect();
    }

});

export const getById = query({
    args: {
        id: v.id("projects")
    },
    handler: async (ctx, args) => {
        const project = await ctx.db.get(args.id);
        if (!project) {
            return null;
        }
        return project;
    }
});

export const rename = mutation({
    args: {
        id: v.id("projects"),
        name : v.string(),
    },
    handler: async (ctx, args) => {
        const identity = await verifyAuth(ctx);
        const project = await ctx.db.get(args.id);
        if (!project) {
            throw new Error("Project Not Found!!");
        }
        if (project.ownerId !== identity.subject) {
            throw new Error("Unauthorized");
        }

       await ctx.db.patch("projects",args.id,{
            name : args.name,
            updatedAt: Date.now(),
        });
        return project;
    }
});

export const updateSettings = mutation({
    args: {
        id: v.id("projects"),
        settings: v.object({
            installCommand: v.optional(v.string()),
            devCommand: v.optional(v.string()),
        }),
    },
    handler: async (ctx, args) => {
        const identity = await verifyAuth(ctx);
        const project = await ctx.db.get(args.id);

        if (!project) {
            throw new Error("Project Not Found!!");
        }

        if (project.ownerId !== identity.subject) {
            throw new Error("Unauthorized");
        }

        await ctx.db.patch("projects", args.id, {
            settings: args.settings,
            updatedAt: Date.now(),
        });

        return args.id;
    },
});

export const remove = mutation({
    args: {
        id: v.id("projects"),
    },
    handler: async (ctx, args) => {
        const identity = await verifyAuth(ctx);
        const project = await ctx.db.get(args.id);
        if (!project) {
            throw new Error("Project Not Found!!");
        }
        if (project.ownerId !== identity.subject) {
            throw new Error("Unauthorized");
        }

        // Delete all files of this project
        const files = await ctx.db.query("files")
            .withIndex("by_project", (q) => q.eq("projectId", args.id))
            .collect();
        for (const file of files) {
            if (file.storageId) {
                try {
                    await ctx.storage.delete(file.storageId);
                } catch {
                    // Ignore storage deletion errors
                }
            }
            await ctx.db.delete(file._id);
        }

        // Delete all messages of this project
        const messages = await ctx.db.query("messages")
            .withIndex("by_project_status", (q) => q.eq("projectId", args.id))
            .collect();
        for (const message of messages) {
            await ctx.db.delete(message._id);
        }

        // Delete all conversations of this project
        const conversations = await ctx.db.query("conversations")
            .withIndex("by_project", (q) => q.eq("projectId", args.id))
            .collect();
        for (const conversation of conversations) {
            await ctx.db.delete(conversation._id);
        }

        // Finally, delete the project itself
        await ctx.db.delete(args.id);

        return { success: true };
    }
});
