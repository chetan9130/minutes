"use client";

import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { toast } from "sonner";
import { 
  Play, 
  Terminal, 
  Download, 
  XCircle, 
  AlertTriangle,
  CheckCircle,
  Loader,
  Clock
} from "lucide-react";
import { cn } from "@/lib/utils";

interface BuildsViewProps {
  projectId: Id<"projects">;
}

export const BuildsView = ({ projectId }: BuildsViewProps) => {
  const builds = useQuery(api.android.getBuilds, { projectId });
  const requestBuild = useMutation(api.android.requestBuild);
  const cancelBuild = useMutation(api.android.cancelBuild);

  const [selectedBuildId, setSelectedBuildId] = useState<Id<"androidBuilds"> | null>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);

  const selectedBuild = builds?.find((b) => b._id === (selectedBuildId ?? builds[0]?._id));
  
  // Trigger auto-scroll on log changes
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedBuild?.logs]);

  const handleStartBuild = async (type: "debug_apk" | "release_apk" | "aab") => {
    try {
      const buildId = await requestBuild({
        projectId,
        buildType: type,
      });

      // Call Inngest trigger event via local API endpoint
      fetch("/api/android/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buildId, projectId }),
      });

      setSelectedBuildId(buildId);
      toast.success("Android compilation job queued successfully.");
    } catch {
      toast.error("Failed to start compilation job.");
    }
  };

  const handleCancelBuild = async (buildId: Id<"androidBuilds">) => {
    try {
      await cancelBuild({
        buildId,
      });
      toast.info("Build cancelled.");
    } catch {
      toast.error("Unable to cancel build.");
    }
  };

  const formatDuration = (ms?: number) => {
    if (!ms) return "0s";
    return `${Math.round(ms / 1000)}s`;
  };

  const formatTime = (ts: number) => {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  return (
    <div className="size-full flex flex-col md:flex-row bg-[#0A0A0B] text-[#e5e2e3] font-body-md select-none">
      {/* Builds History List (Left Sidebar) */}
      <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-surface-bright flex flex-col bg-surface-container-lowest shrink-0">
        <div className="p-4 border-b border-surface-bright space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-xs uppercase tracking-wider text-primary">Gradle Compiler</span>
          </div>
          
          <div className="flex flex-col gap-2">
            <button
              onClick={() => handleStartBuild("debug_apk")}
              className="w-full bg-[#2E2E33] hover:bg-[#3E3E44] text-xs font-semibold py-2 px-3 rounded flex items-center justify-center gap-2 cursor-pointer transition-all border border-surface-bright"
            >
              <Play className="size-3.5 text-primary-container" />
              Build Debug APK
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleStartBuild("release_apk")}
                className="bg-surface hover:bg-surface-container-high border border-surface-bright text-[11px] font-medium py-1.5 px-2 rounded flex items-center justify-center gap-1 cursor-pointer transition-all"
              >
                Release APK
              </button>
              <button
                onClick={() => handleStartBuild("aab")}
                className="bg-surface hover:bg-surface-container-high border border-surface-bright text-[11px] font-medium py-1.5 px-2 rounded flex items-center justify-center gap-1 cursor-pointer transition-all"
              >
                Build Bundle (AAB)
              </button>
            </div>
          </div>
        </div>

        {/* History Grid List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <span className="text-[10px] text-secondary opacity-50 uppercase tracking-wider pl-1 block mb-2">Build History</span>
          
          {builds === undefined ? (
            <div className="flex items-center justify-center p-8">
              <Loader className="size-5 animate-spin text-secondary opacity-50" />
            </div>
          ) : builds.length === 0 ? (
            <div className="text-center p-8 border border-dashed border-surface-bright rounded text-xs text-secondary opacity-60">
              No builds executed yet.
            </div>
          ) : (
            builds.map((build) => {
              const isSelected = selectedBuild?._id === build._id;
              const isRunning = build.status === "building" || build.status === "queued";
              
              return (
                <div
                  key={build._id}
                  onClick={() => setSelectedBuildId(build._id)}
                  className={cn(
                    "p-3 rounded border cursor-pointer transition-all flex flex-col justify-between h-24 hover:bg-surface/40",
                    isSelected 
                      ? "border-primary-container bg-primary-container/5" 
                      : "border-surface-bright bg-surface/10"
                  )}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-code-sm text-[10px] text-secondary/60">
                        {build.buildType === "aab" ? "BUNDLE" : "APK"} // {formatTime(build.createdAt)}
                      </span>
                      <h5 className="font-bold text-xs text-primary mt-0.5 uppercase tracking-wide">
                        {build.buildType.replace("_", " ")}
                      </h5>
                    </div>

                    <span className={cn(
                      "text-[9px] font-bold px-1.5 py-0.5 rounded",
                      build.status === "completed" && "bg-success/10 text-emerald-400 border border-emerald-500/20",
                      build.status === "building" && "bg-primary-container/10 text-primary-container border border-primary-container/20 animate-pulse",
                      build.status === "queued" && "bg-secondary/10 text-secondary border border-secondary/20",
                      build.status === "failed" && "bg-error/10 text-error border border-error/20",
                      build.status === "cancelled" && "bg-surface-container-highest text-secondary border border-surface-bright"
                    )}>
                      {build.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-secondary opacity-75">
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      {build.status === "completed" ? formatDuration(build.duration) : "Running..."}
                    </span>
                    {isRunning && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCancelBuild(build._id);
                        }}
                        className="text-error hover:underline flex items-center gap-0.5 text-[9px] cursor-pointer"
                      >
                        <XCircle className="size-3" />
                        Cancel
                      </button>
                    )}
                    {build.status === "completed" && build.artifactUrl && (
                      <div className="flex items-center gap-2">
                        <a
                          href={build.artifactUrl}
                          download
                          onClick={(e) => e.stopPropagation()}
                          className="text-primary hover:underline flex items-center gap-0.5 text-[9px] font-bold"
                        >
                          <Download className="size-3" />
                          Download
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Logs Streaming Console (Right Panel) */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#000000]">
        <div className="h-8.75 flex items-center px-4 bg-surface border-b border-surface-bright text-xs font-bold text-secondary uppercase tracking-wider gap-2">
          <Terminal className="size-4 text-primary" />
          Gradle Compilation Output Console
        </div>
        
        <div className="flex-1 p-4 font-code-sm text-xs leading-relaxed overflow-y-auto space-y-1 select-text selection:bg-primary-container/20 text-[#A9B1D6]">
          {selectedBuild ? (
            selectedBuild.logs ? (
              selectedBuild.logs.split("\n").map((line, idx) => {
                let colorClass = "text-secondary";
                if (line.startsWith("> Task")) {
                  colorClass = "text-primary-container font-semibold";
                } else if (line.startsWith("BUILD SUCCESSFUL")) {
                  colorClass = "text-emerald-400 font-bold";
                } else if (line.includes("Error:") || line.includes("FAILED")) {
                  colorClass = "text-red-400 font-bold";
                } else if (line.includes("Compiling") || line.includes("Processing")) {
                  colorClass = "text-white opacity-90";
                }
                
                return (
                  <div key={idx} className={colorClass}>
                    {line}
                  </div>
                );
              })
            ) : (
              <div className="text-secondary opacity-50 italic">Initialising logs stream pipeline...</div>
            )
          ) : (
            <div className="size-full flex flex-col items-center justify-center gap-3 text-secondary opacity-40 italic">
              <Terminal className="size-8" />
              <span>Select or start a build to monitor telemetry output.</span>
            </div>
          )}
          <div ref={logsEndRef} />
        </div>
      </div>
    </div>
  );
};
