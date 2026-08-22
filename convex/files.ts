import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { verifyAuth } from "./auth";
import { Id,Doc } from "./_generated/dataModel";

export const getFiles = query({
    args: {projectId: v.id("projects")},
    handler: async (ctx,args) => {
        const identity = await verifyAuth(ctx);

        const project = await ctx.db.get("projects",args.projectId);

        if(!project)
        {
            throw new Error("Project not Found");
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }
        return await ctx.db
        .query("files")
        .withIndex("by_project",(q)=>q.eq("projectId",args.projectId))
        .collect();


    }

});


export const getFile = query({
    args: {id: v.id("files")},
    handler: async (ctx,args) => {
        const identity = await verifyAuth(ctx);

        const file = await ctx.db.get("files",args.id);
        if(!file)
        {
            return null;
        }
        
        const project = await ctx.db.get("projects",file.projectId);
        
        if(!project)
        {
            return null;
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }
        return file;
    }
});

export const getFilePath = query({
  args: { id: v.id("files") },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);

    const file = await ctx.db.get("files", args.id);

    if (!file) {
      return [];
    }

    const project = await ctx.db.get("projects", file.projectId);

    if (!project) {
      return [];
    }

    if (project.ownerId !== identity.subject) {
      throw new Error("Unauthorized to access this project");
    }

    const path: { _id: string; name: string }[] = [];
    let currentId: Id<"files"> | undefined = args.id;

    while (currentId) {
      const file = (await ctx.db.get("files", currentId)) as 
        | Doc<"files">
        | undefined;
      if (!file) break;

      path.unshift({ _id: file._id, name: file.name });
      currentId = file.parentId;
    }

    return path;
  },
});



export const getFolderContents = query({
    args: {projectId: v.id("projects"),
        parentId:v.optional(v.id("files")),
    },
    handler: async (ctx,args) => {
        const identity = await verifyAuth(ctx);

        const project = await ctx.db.get("projects",args.projectId);

        if(!project)
        {
            throw new Error("Project not Found");
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }
        const files = await ctx.db
        .query("files")
        .withIndex("by_project_parent",(q)=>q.
         eq("projectId",args.projectId)
        .eq("parentId",args.parentId))
        .collect();
//sort

return files.sort((a, b)=> {
    if(a.type === "folder" && b.type==="file") return -1; 
    if(a.type === "file" && b.type==="folder") return 1; 

    return a.name.localeCompare(b.name);

});
    },

});

export const createFile = mutation({
    args: {projectId: v.id("projects"),
        parentId:v.optional(v.id("files")),
        name:v.string(),
        content:v.string(),
    },
    handler: async (ctx,args) => {
        const identity = await verifyAuth(ctx);

        const project = await ctx.db.get("projects",args.projectId);

        if(!project)
        {
            throw new Error("Project not Found");
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }
        const files = await ctx.db
        .query("files")
        .withIndex("by_project_parent",(q)=>q.
         eq("projectId",args.projectId)
        .eq("parentId",args.parentId))
        .collect();
        const existing = files.find((files)=>files.name === args.name && files.type==="file");
        
        if(existing) throw new Error("File already exists");

        await ctx.db.insert("files",{
            projectId: args.projectId,
            name:args.name,
            content:args.content,
            type:"file",
            parentId:args.parentId,
            updatedAt:Date.now(),
        });

        const androidIndicators = [
            "settings.gradle",
            "settings.gradle.kts",
            "build.gradle",
            "build.gradle.kts",
            "AndroidManifest.xml",
            "gradle.properties",
        ];

        const isAndroidIndicator = androidIndicators.includes(args.name);

        await ctx.db.patch("projects",args.projectId,{
            updatedAt:Date.now(),
            ...(isAndroidIndicator ? { projectType: "android" } : {})
        });

    },

});

export const createFolder = mutation({
    args: {projectId: v.id("projects"),
        parentId:v.optional(v.id("files")),
        name:v.string(),
        
    },
    handler: async (ctx,args) => {
        const identity = await verifyAuth(ctx);

        const project = await ctx.db.get("projects",args.projectId);

        if(!project)
        {
            throw new Error("Project not Found");
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }
        const files = await ctx.db
        .query("files")
        .withIndex("by_project_parent",(q)=>q.
         eq("projectId",args.projectId)
        .eq("parentId",args.parentId))
        .collect();
        const existing = files.find((files)=>files.name === args.name && files.type==="folder");
        
        if(existing) throw new Error("folder already exists");

        await ctx.db.insert("files",{
            projectId: args.projectId,
            name:args.name,
            
            type:"folder",
            parentId:args.parentId,
            updatedAt:Date.now(),
        });
await ctx.db.patch("projects",args.projectId,{
    updatedAt:Date.now(),
})

    },

});

export const renameFile = mutation({
    args:{
        id:v.id("files"),
        newName:v.string(),
    },
    handler: async(ctx,args)=>{
        const identity = await verifyAuth(ctx);
        const file = await ctx.db.get("files",args.id);

        if(!file){
            throw new Error("File not found");
        }

        const project = await ctx.db.get("projects",file.projectId);

        if(!project)
        {
            throw new Error("Project not Found");
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }

 const siblings = await ctx.db
        .query("files")
        .withIndex("by_project_parent",(q)=>q.
         eq("projectId",file.projectId)
        .eq("parentId",file.parentId))
        .collect();


        const existing = siblings.find((sibling)=>
            sibling.name === args.newName &&
            sibling.type === file.type &&
            sibling._id !== args.id
        );

        if(existing)
        {
            throw new Error(
                `A ${file.type} with this name already exists in this location`
            );
        }

       await ctx.db.patch("files",args.id,{
        name:args.newName,
        updatedAt:Date.now(),
       }) ;

        const androidIndicators = [
            "settings.gradle",
            "settings.gradle.kts",
            "build.gradle",
            "build.gradle.kts",
            "AndroidManifest.xml",
            "gradle.properties",
        ];

        const isAndroidIndicator = androidIndicators.includes(args.newName);

        await ctx.db.patch("projects",file.projectId,{
            updatedAt:Date.now(),
            ...(isAndroidIndicator ? { projectType: "android" } : {})
        });

    }
})


export const deleteFile = mutation({
  args: {
    id: v.id("files"),
  },

  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);

    const file = await ctx.db.get(args.id);

    if (!file) {
      throw new Error("File not found");
    }

    const project = await ctx.db.get(file.projectId);

    if (!project) {
      throw new Error("Project not Found");
    }

    if (project.ownerId !== identity.subject) {
      throw new Error("Unauthorized to access this project");
    }

    const deleteRecursive = async (fileId: Id<"files">) => {
      const item = await ctx.db.get(fileId);

      if (!item) return;

      // delete children first if folder
      if (item.type === "folder") {
        const children = await ctx.db
          .query("files")
          .withIndex("by_project_parent", (q) =>
            q.eq("projectId", item.projectId).eq("parentId", fileId)
          )
          .collect();

        for (const child of children) {
          await deleteRecursive(child._id);
        }
      }

      // delete storage if exists
      if (item.storageId) {
        await ctx.storage.delete(item.storageId);
      }

      // delete current item
      await ctx.db.delete(fileId);
    };

    await deleteRecursive(args.id);

    await ctx.db.patch(file.projectId, {
      updatedAt: Date.now(),
    });
  },
});

export const updateFile = mutation({
args:{
    id:v.id("files"),
    content:v.string(),
},
handler: async(ctx,args)=>{
     const identity = await verifyAuth(ctx);
        const file = await ctx.db.get("files",args.id);

        if(!file){
            throw new Error("File not found");
        }

        const project = await ctx.db.get("projects",file.projectId);

        if(!project)
        {
            throw new Error("Project not Found");
        }
        if(project.ownerId !== identity.subject)
        {
            throw new Error("Unauthorized to access this project");
        }

        const now = Date.now();

        await ctx.db.patch("files",args.id,{
            content:args.content,
            updatedAt: now, 
        });
await ctx.db.patch("projects",file.projectId,{
    updatedAt:now,
})

}
});

export const getFilesWithUrls = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);

    const project = await ctx.db.get("projects", args.projectId);

    if (!project) {
      throw new Error("Project not Found");
    }
    if (project.ownerId !== identity.subject) {
      throw new Error("Unauthorized to access this project");
    }

    const files = await ctx.db
      .query("files")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    return await Promise.all(
      files.map(async (file) => {
        if (file.storageId) {
          const url = await ctx.storage.getUrl(file.storageId);
          return { ...file, storageUrl: url };
        }
        return { ...file, storageUrl: null };
      })
    );
  },
});

