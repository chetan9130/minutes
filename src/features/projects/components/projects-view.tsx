"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser, UserButton } from "@clerk/nextjs";
import { formatDistanceToNow } from "date-fns";

import { cn } from "@/lib/utils";
import { ProjectsCommandDialog } from "./projects-command-dialog";
import { ImportGithubDialog } from "./import-github-dialog";
import { CreateProjectDialog } from "./create-project-dialog";
import { DeleteConfirmDialog } from "./projects-list";
import { useCreateProject, useProjectsPartial, useDeleteProject } from "../hooks/use-projects";
import { Trash2Icon } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Id } from "../../../../convex/_generated/dataModel";

// Deterministic mock data generator based on project ID
const getDeterministicMetadata = (id: string, name: string) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  hash = Math.abs(hash);

  const languagesList = [
    ["RUST", "WASM"],
    ["GO", "K8S"],
    ["REACT", "TS"],
    ["PYTHON", "TOR"],
    ["NEXTJS", "TAILWIND"],
    ["CPP", "OPENGL"]
  ];
  
  const descriptions = [
    "Reimagining the tactical dashboard interface for high-performance clandestine operations. Integrated with real-time neural link monitoring.",
    "Integrated cryptography module with post-quantum handshake protocols. Runs securely on edge nodes.",
    "Neural link signal telemetry processing and real-time visualization pipeline. Capable of rendering up to 10k data points.",
    "Distributed ledger node tracking for clandestine message broadcasts. Uses decentralized mesh routing.",
    "Anomalous packet inspection and deep network pattern telemetry. Powered by predictive AI kernels.",
    "Tactical HUD interface rendering engine using accelerated web graphics. Highly optimized for resource-constrained systems."
  ];

  const images = [
    "https://lh3.googleusercontent.com/aida-public/AB6AXuBvbOU-zLDV91CDQQM-vMkrdpEf9sADcWvjp2CbOdlPqre5LG3C7uNwU0RzihHhbx7qk2HGl0uSSqEjcQVOpo_pWaxxvwQXQBj2Wiab5Q69M0L_bNqtWA9CgkDJxbFHn6ga4dZa87VTF1hNZ8AUNI-k1EG8Z299IxC0f0HHJWAgtqyKEaHq1bFYx2oliGnr_43lS4UHOnpe6bf1y9XGPN1iPk2W11aR0B6taX2U9aquqwL8mdbDeoPATRIxwdnxY49gIUlDinSJ6GoW",
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1544256718-3bcf237f3974?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=80&w=800&auto=format&fit=crop"
  ];

  const branches = ["main", "dev-branch", "v2-alpha", "stable", "patch-1"];

  const langs = languagesList[hash % languagesList.length];
  const desc = descriptions[hash % descriptions.length];
  const img = images[hash % images.length];
  const branch = branches[hash % branches.length];
  const commits = `${((hash % 90) + 10) * 10} commits`;
  const projectCode = `#PRJ-${String((hash % 9000) + 1000)}-${String.fromCharCode(65 + (hash % 26))}`;

  return { langs, desc, img, branch, commits, projectCode };
};

const formatTimestamp = (timestamp: number) => {
  try {
    return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
  } catch {
    return "just now";
  }
};

export const ProjectsView = () => {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const createProject = useCreateProject();
  const deleteProject = useDeleteProject();
  const projects = useProjectsPartial(6);

  const [commandDialogOpen, setCommandDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: Id<"projects">; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const handleDeleteClick = (id: Id<"projects">, name: string) => {
    setDeleteTarget({ id, name });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteProject({ id: deleteTarget.id });
      toast.success(`Project "${deleteTarget.name}" deleted.`);
      setDeleteTarget(null);
    } catch {
      toast.error("Failed to delete project.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCreateProject = useCallback(() => {
    setCreateDialogOpen(true);
  }, []);

  const handleSync = () => {
    if (isSyncing) return;
    setIsSyncing(true);

    setTimeout(() => {
      setIsSyncing(false);
      toast.success("Signal telemetry successfully synchronized.");
    }, 1500);
  };

  useEffect(() => {
    const handleKeyboardShortcut = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "n"
      ) {
        e.preventDefault();
        handleCreateProject();
      }
    };

    document.addEventListener("keydown", handleKeyboardShortcut);
    return () => {
      document.removeEventListener("keydown", handleKeyboardShortcut);
    };
  }, [handleCreateProject]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === "k") {
          e.preventDefault();
          setCommandDialogOpen(true);
        }
        if (e.key.toLowerCase() === "i") {
          e.preventDefault();
          setImportDialogOpen(true);
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isLoading = projects === undefined;
  const [mostRecent, ...recentHistory] = projects || [];

  return (
    <div className="batcave-theme flex h-screen overflow-hidden bg-[#0A0A0B] text-[#e5e2e3] font-body-md select-none w-screen">
      <ProjectsCommandDialog
        open={commandDialogOpen}
        onOpenChange={setCommandDialogOpen}
      />
      <ImportGithubDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
      />
      <CreateProjectDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
      />
      <DeleteConfirmDialog
        open={deleteTarget !== null}
        projectName={deleteTarget?.name || ""}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        isSubmitting={isDeleting}
      />
      
      {/* Sidebar Navigation Shell */}
      <aside className="flex flex-col h-full py-4 gap-stack-md bg-surface-container-lowest text-primary border-r border-surface-bright docked left-0 w-16 md:w-64 z-50 flex-shrink-0">
        <div className="px-6 mb-8 flex items-center justify-between">
          <span className="font-headline-md text-headline-md text-primary hidden md:block">Minutes</span>
          <span className="font-headline-md text-headline-md text-primary md:hidden">M</span>
        </div>
        <nav className="flex-1 space-y-1">
          <a className="flex items-center px-6 py-3 border-l-2 border-primary bg-surface-container text-primary font-bold scale-95 transition-transform" href="#">
            <span className="material-symbols-outlined mr-3">folder_open</span>
            <span className="font-label-md text-label-md hidden md:block">Explorer</span>
          </a>
          <button 
            onClick={() => setCommandDialogOpen(true)}
            className="w-full flex items-center px-6 py-3 text-secondary-container hover:text-on-secondary-container hover:bg-surface-container-high transition-opacity text-left cursor-pointer"
          >
            <span className="material-symbols-outlined mr-3">search</span>
            <span className="font-label-md text-label-md hidden md:block">Search</span>
          </button>
          <button 
            onClick={() => setImportDialogOpen(true)}
            className="w-full flex items-center px-6 py-3 text-secondary-container hover:text-on-secondary-container hover:bg-surface-container-high transition-opacity text-left cursor-pointer"
          >
            <span className="material-symbols-outlined mr-3">account_tree</span>
            <span className="font-label-md text-label-md hidden md:block">Git</span>
          </button>
          {/* <button 
            onClick={() => {
              toast.info("SYSTEM: Debug telemetry active. Monitoring kernel signals.");
            }}
            className="w-full flex items-center px-6 py-3 text-secondary-container hover:text-on-secondary-container hover:bg-surface-container-high transition-opacity text-left cursor-pointer"
          >
            <span className="material-symbols-outlined mr-3">play_circle</span>
            <span className="font-label-md text-label-md hidden md:block">Debug</span>
          </button>
          <button 
            onClick={() => {
              toast.info("SYSTEM: Core extensions verified and active.");
            }}
            className="w-full flex items-center px-6 py-3 text-secondary-container hover:text-on-secondary-container hover:bg-surface-container-high transition-opacity text-left cursor-pointer"
          >
            <span className="material-symbols-outlined mr-3">extension</span>
            <span className="font-label-md text-label-md hidden md:block">Extensions</span>
          </button> */}
        </nav>
        <div className="mt-auto px-6 space-y-4">
          <div className="flex items-center gap-3 py-4 border-t border-surface-bright">
            <div className="w-8 h-8 rounded bg-primary-container flex items-center justify-center text-on-primary overflow-hidden">
              <UserButton/>
            </div>
            <div className="hidden md:block overflow-hidden">
              <p className="font-label-md text-label-md text-on-surface truncate max-w-[140px]">
                {isLoaded && user?.fullName ? user.fullName.toUpperCase() : "OPERATOR_01"}
              </p>
              <p className="text-[10px] text-secondary opacity-50">Active Session</p>
            </div>
          </div>
          {/* <button 
            onClick={handleSync}
            disabled={isSyncing}
            className="w-full bg-primary-container text-on-primary py-2 font-label-md text-label-md rounded flex items-center justify-center gap-2 glow-hover transition-all disabled:opacity-50 cursor-pointer"
          >
            <span className={cn("material-symbols-outlined text-sm", isSyncing && "animate-spin")}>sync</span>
            <span className="hidden md:block">{isSyncing ? "SYNCING..." : "SYNC_SIGNAL"}</span>
          </button> */}
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top App Bar Shell */}
        <header className="flex justify-between items-center h-12 px-container-margin w-full z-50 bg-surface text-primary border-b border-surface-bright flex-shrink-0">
          <div className="flex items-center gap-8">
            <span className="font-headline-lg text-headline-lg font-bold text-primary tracking-tighter">Minutes</span>
            <nav className="hidden md:flex gap-6">
              {/* <span className="font-label-md text-label-md text-primary border-b-2 border-primary pb-1 cursor-pointer">File</span>
              <button onClick={() => setCommandDialogOpen(true)} className="font-label-md text-label-md text-secondary hover:text-on-surface-variant transition-colors duration-150 cursor-pointer">Edit</button>
              <button onClick={() => setCommandDialogOpen(true)} className="font-label-md text-label-md text-secondary hover:text-on-surface-variant transition-colors duration-150 cursor-pointer">Selection</button>
              <button onClick={() => toast.info("Terminal console unavailable in this view.")} className="font-label-md text-label-md text-secondary hover:text-on-surface-variant transition-colors duration-150 cursor-pointer">Terminal</button> */}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative group cursor-pointer" onClick={() => setCommandDialogOpen(true)}>
              <input 
                readOnly
                className="bg-surface-container-low border border-surface-bright px-3 py-1 text-xs w-48 focus:w-64 focus:border-primary-container focus:ring-1 focus:ring-primary-container/20 transition-all outline-none text-on-surface cursor-pointer" 
                placeholder="Search resources..." 
                type="text"
              />
              <span className="absolute right-2 top-1.5 text-secondary opacity-40 font-code-sm text-[10px]">Ctrl+K</span>
            </div>
            {/* <button 
              onClick={() => toast.info("No new notifications")}
              className="material-symbols-outlined text-secondary hover:text-primary transition-colors cursor-pointer"
            >
              notifications
            </button>
            <button 
              onClick={() => toast.info("Opening settings panel...")}
              className="material-symbols-outlined text-secondary hover:text-primary transition-colors cursor-pointer"
            >
              settings
            </button> */}
          </div>
        </header>

        {/* Dashboard Content */}
        <div className="flex-1 overflow-y-auto p-container-margin bg-[#0A0A0B]">
          {/* Hero Action Area */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-stack-md mb-stack-lg animate-fade-in">
            <button 
              onClick={handleCreateProject}
              className="monolithic-border bg-surface-container p-8 text-left group hover:border-primary-container transition-all relative overflow-hidden glow-hover cursor-pointer"
            >
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <span className="material-symbols-outlined text-8xl">add_box</span>
              </div>
              <span className="material-symbols-outlined text-primary-container mb-4">add_circle</span>
              <h2 className="font-headline-md text-headline-md text-primary mb-2">New Project</h2>
              <p className="font-body-md text-body-md text-secondary max-w-xs">Initialize a fresh tactical workspace with pre-configured build tools.</p>
              <div className="mt-6 flex items-center gap-2">
                <span className="px-2 py-1 bg-surface-container-high border border-surface-bright font-code-sm text-code-sm text-secondary">Ctrl</span>
                <span className="text-secondary">+</span>
                <span className="px-2 py-1 bg-surface-container-high border border-surface-bright font-code-sm text-code-sm text-secondary">Shift</span>
                <span className="text-secondary">+</span>
                <span className="px-2 py-1 bg-surface-container-high border border-surface-bright font-code-sm text-code-sm text-secondary">N</span>
              </div>
            </button>
            <button 
              onClick={() => setImportDialogOpen(true)}
              className="monolithic-border bg-surface-container p-8 text-left group hover:border-surface-bright transition-all relative overflow-hidden cursor-pointer"
            >
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <span className="material-symbols-outlined text-8xl">cloud_download</span>
              </div>
              <span className="material-symbols-outlined text-secondary mb-4">download</span>
              <h2 className="font-headline-md text-headline-md text-on-surface mb-2">Import Project</h2>
              <p className="font-body-md text-body-md text-secondary max-w-xs">Clone existing repositories or load local directories into the Batcave.</p>
              <div className="mt-6 flex items-center gap-2">
                <span className="px-2 py-1 bg-surface-container-high border border-surface-bright font-code-sm text-code-sm text-secondary">Ctrl</span>
                <span className="text-secondary">+</span>
                <span className="px-2 py-1 bg-surface-container-high border border-surface-bright font-code-sm text-code-sm text-secondary">Shift</span>
                <span className="text-secondary">+</span>
                <span className="px-2 py-1 bg-surface-container-high border border-surface-bright font-code-sm text-code-sm text-secondary">I</span>
              </div>
            </button>
          </div>

          {/* Last Edited Spotlight */}
          <section className="mb-stack-lg">
            <h3 className="font-label-md text-label-md text-secondary uppercase tracking-[0.2em] mb-4 opacity-60">Last Opened</h3>
            
            {isLoading ? (
              // Loading Skeleton for Spotlight
              <div className="monolithic-border border-l-4 border-l-primary-container bg-surface-container-high p-6 flex flex-col md:flex-row items-center gap-8 animate-pulse w-full">
                <div className="w-full md:w-1/3 aspect-[2.07] bg-surface-container rounded-sm monolithic-border" />
                <div className="flex-1 space-y-4 w-full">
                  <div className="h-4 bg-surface-container rounded w-1/4" />
                  <div className="h-6 bg-surface-container rounded w-3/4" />
                  <div className="h-4 bg-surface-container rounded w-5/6" />
                  <div className="h-10 bg-surface-container rounded w-1/3" />
                </div>
              </div>
            ) : mostRecent ? (
              (() => {
                const meta = getDeterministicMetadata(mostRecent._id, mostRecent.name);
                return (
                  <ContextMenu>
                    <ContextMenuTrigger asChild>
                      <div className="monolithic-border border-l-4 border-l-primary-container bg-surface-container-high p-6 flex flex-col md:flex-row items-center gap-8 group w-full relative">
                        <div className="w-full md:w-1/3 aspect-[2.07] overflow-hidden monolithic-border">
                          <img 
                            alt="Dashboard Preview" 
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" 
                            src={meta.img}
                          />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <span className={cn("px-2 py-0.5 font-code-sm text-[10px] font-bold", mostRecent.projectType === "android" ? "bg-[#3DDC84]/20 text-[#3DDC84]" : "bg-[#61DAFB]/20 text-[#61DAFB]")}>
                              {mostRecent.importStatus === "importing" ? "IMPORTING" : mostRecent.projectType === "android" ? "ANDROID" : "WEB DEV"}
                            </span>
                            <span className="font-code-sm text-code-sm text-secondary opacity-50">{meta.projectCode}</span>
                          </div>
                          <h4 className="font-headline-md text-headline-md text-primary mb-2">Project: {mostRecent.name}</h4>
                          <p className="font-body-md text-body-md text-secondary mb-6 line-clamp-2">
                            {meta.desc}
                          </p>
                          <div className="flex gap-4">
                            <Link 
                              href={`/projects/${mostRecent._id}`}
                              className="bg-primary-container text-on-primary px-6 py-2 font-label-md text-label-md font-bold glow-hover flex items-center justify-center transition-all cursor-pointer"
                            >
                              OPEN PROJECT
                            </Link>
                          </div>
                        </div>
                        <div className="text-right hidden lg:block flex-shrink-0 pr-8">
                          <p className="font-code-sm text-code-sm text-secondary opacity-40">LAST_EDITED</p>
                          <p className="font-headline-md text-headline-md text-primary-container">
                            {formatTimestamp(mostRecent.updatedAt).toUpperCase()}
                          </p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            handleDeleteClick(mostRecent._id, mostRecent.name);
                          }}
                          className="absolute right-4 top-4 p-1.5 rounded-sm hover:bg-surface-container-highest text-secondary hover:text-error transition-all opacity-0 group-hover:opacity-100 cursor-pointer z-10"
                          title="Delete Project"
                        >
                          <Trash2Icon className="size-4" />
                        </button>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="batcave-theme bg-surface-container border border-surface-bright text-on-surface rounded-md font-body-md w-48 shadow-2xl p-1.5">
                      <ContextMenuItem
                        onClick={() => handleDeleteClick(mostRecent._id, mostRecent.name)}
                        className="text-error hover:text-error-container focus:bg-error-container/20 focus:text-error font-label-md text-xs cursor-pointer flex items-center justify-between py-1.5 px-2.5 rounded-sm transition-colors"
                      >
                        <span>Delete Project</span>
                        <Trash2Icon className="size-3.5" />
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                );
              })()
            ) : (
              <div className="monolithic-border border-l-4 border-l-primary-container bg-surface-container-high p-8 text-center w-full">
                <span className="material-symbols-outlined text-4xl text-secondary mb-2">folder_open</span>
                <p className="font-body-md text-secondary">No projects found. Create a new Android or Web project to get started.</p>
              </div>
            )}
          </section>

          {/* Recent Projects Grid */}
          <section>
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-label-md text-label-md text-secondary uppercase tracking-[0.2em] opacity-60">Recent History</h3>
              <div className="flex gap-2">
                <button 
                  onClick={() => setCommandDialogOpen(true)}
                  className="material-symbols-outlined p-1 text-secondary hover:text-primary border border-surface-bright cursor-pointer"
                >
                  grid_view
                </button>
              </div>
            </div>

            {isLoading ? (
              // Loading Skeletons for grid
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-stack-md">
                {[1, 2, 3, 4].map(idx => (
                  <div key={idx} className="monolithic-border bg-surface-container p-4 animate-pulse h-36 flex flex-col justify-between">
                    <div className="h-4 bg-surface-container-high rounded w-3/4" />
                    <div className="h-3 bg-surface-container-high rounded w-1/2" />
                    <div className="flex gap-2">
                      <div className="h-4 bg-surface-container-high rounded w-8" />
                      <div className="h-4 bg-surface-container-high rounded w-10" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentHistory.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-stack-md">
                {recentHistory.map((project) => {
                  const meta = getDeterministicMetadata(project._id, project.name);
                  return (
                    <ContextMenu key={project._id}>
                      <ContextMenuTrigger asChild>
                        <div className="relative group/card w-full h-36">
                          <Link 
                            href={`/projects/${project._id}`}
                            className="monolithic-border bg-surface-container p-4 hover:bg-surface-container-high transition-colors cursor-pointer flex flex-col justify-between h-full w-full"
                          >
                            <div>
                              <div className="flex justify-between items-start mb-2">
                                <span className={cn("px-2 py-0.5 font-code-sm text-[10px] font-bold", project.projectType === "android" ? "bg-[#3DDC84]/20 text-[#3DDC84]" : "bg-[#61DAFB]/20 text-[#61DAFB]")}>
                                  {project.projectType === "android" ? "ANDROID" : "WEB DEV"}
                                </span>
                                <span className="font-code-sm text-[10px] text-secondary opacity-40 uppercase truncate max-w-[100px] pr-6">
                                  {formatTimestamp(project.updatedAt)}
                                </span>
                              </div>
                              <h5 className="font-headline-sm text-on-surface font-bold mb-1 truncate text-sm">
                                {project.name}
                              </h5>
                              <p className="text-[11px] text-secondary opacity-50 mb-2 truncate">
                                {meta.branch} // {meta.commits}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              {meta.langs.map((lang, lidx) => (
                                <span key={lidx} className="px-2 py-0.5 bg-surface-container-highest text-secondary font-code-sm text-[10px]">
                                  {lang}
                                </span>
                              ))}
                            </div>
                          </Link>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              handleDeleteClick(project._id, project.name);
                            }}
                            className="absolute right-3 top-3.5 p-1 rounded-sm hover:bg-surface-container-highest text-secondary hover:text-error transition-all opacity-0 group-hover/card:opacity-100 cursor-pointer z-10"
                            title="Delete Project"
                          >
                            <Trash2Icon className="size-3.5" />
                          </button>
                        </div>
                      </ContextMenuTrigger>
                      <ContextMenuContent className="batcave-theme bg-surface-container border border-surface-bright text-on-surface rounded-md font-body-md w-48 shadow-2xl p-1.5">
                        <ContextMenuItem
                          onClick={() => handleDeleteClick(project._id, project.name)}
                          className="text-error hover:text-error-container focus:bg-error-container/20 focus:text-error font-label-md text-xs cursor-pointer flex items-center justify-between py-1.5 px-2.5 rounded-sm transition-colors"
                        >
                          <span>Delete Project</span>
                          <Trash2Icon className="size-3.5" />
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  );
                })}
              </div>
            ) : (
              <div className="monolithic-border bg-surface-container p-8 text-center text-secondary w-full">
                No recent history.
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
