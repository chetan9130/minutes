"use client";

import React, { useState, lazy } from "react";
import { Allotment } from "allotment";

import { cn } from "@/lib/utils";
import { EditorView } from "@/features/editor/components/editor-view";

import { FileExplorer } from "./file-explorer.tsx";
import { Id } from "../../../../convex/_generated/dataModel";
import { PreviewView } from "./preview-view";
import { AndroidPreview } from "@/features/preview/components/android-preview";
import { BuildsView } from "./builds-view";
import { EmulatorView } from "./emulator-view";
import { ExportPopover } from "./export-popover";
import { useProject } from "../hooks/use-projects";

const DeviceManagerLazy = lazy(() => import("./device-manager"));

const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 800;
const DEFAULT_SIDEBAR_WIDTH = 350;
const DEFAULT_MAIN_SIZE = 1000;

const Tab = ({
  label,
  isActive,
  onClick
}: {
  label: string;
  isActive: boolean;
  onClick: () => void;
}) => {
  return (
    <div
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 h-full px-4 cursor-pointer text-secondary hover:text-primary hover:bg-surface-container-high/40 border-r border-surface-bright bg-surface-container-lowest font-body-md transition-colors",
        isActive && "active-tab-glow bg-[#0A0A0B] text-primary font-semibold"
      )}
    >
      <span className="text-sm">{label}</span>
    </div>
  );
};

export const ProjectIdView = ({ 
  projectId
}: { 
  projectId: Id<"projects">
}) => {
  const project = useProject(projectId);
  const [activeView, setActiveView] = useState<"editor" | "preview" | "builds" | "emulator" | "devices">("editor");

  const isAndroid = project?.projectType === "android";

  return (
    <div className="h-full flex flex-col batcave-theme bg-surface-container-lowest text-on-surface select-none font-body-md">
      <nav className="h-8.75 flex items-center bg-surface border-b border-surface-bright shrink-0">
        <Tab
          label="Code"
          isActive={activeView === "editor"}
          onClick={() => setActiveView("editor")}
        />
        <Tab
          label={isAndroid ? "UI Preview" : "Preview"}
          isActive={activeView === "preview"}
          onClick={() => setActiveView("preview")}
        />
        {isAndroid && (
          <>
            <Tab
              label="Emulator"
              isActive={activeView === "emulator"}
              onClick={() => setActiveView("emulator")}
            />
            <Tab
              label="Builds"
              isActive={activeView === "builds"}
              onClick={() => setActiveView("builds")}
            />
            <Tab
              label="Devices"
              isActive={activeView === "devices"}
              onClick={() => setActiveView("devices")}
            />
          </>
        )}
        <div className="flex-1 flex justify-end h-full">
          <ExportPopover projectId={projectId} />
        </div>
      </nav>
      <div className="flex-1 relative bg-[#0A0A0B]">
        <div className={cn(
          "absolute inset-0",
          activeView === "editor" ? "visible" : "invisible"
        )}>
          <Allotment defaultSizes={[DEFAULT_SIDEBAR_WIDTH, DEFAULT_MAIN_SIZE]}>
            <Allotment.Pane
              snap
              minSize={MIN_SIDEBAR_WIDTH}
              maxSize={MAX_SIDEBAR_WIDTH}
              preferredSize={DEFAULT_SIDEBAR_WIDTH}
            >
              {isAndroid ? (
                <Allotment vertical>
                  <Allotment.Pane preferredSize="40%" minSize={100}>
                    <FileExplorer projectId={projectId} />
                  </Allotment.Pane>
                  <Allotment.Pane preferredSize="60%" minSize={250}>
                    <div className="h-full border-t border-surface-bright flex flex-col bg-[#0A0A0B]">
                      <EmulatorView projectId={projectId} compact={true} />
                    </div>
                  </Allotment.Pane>
                </Allotment>
              ) : (
                <FileExplorer projectId={projectId} />
              )}
            </Allotment.Pane>
            <Allotment.Pane>
              <EditorView projectId={projectId} />
            </Allotment.Pane>
          </Allotment>
        </div>
        
        <div className={cn(
          "absolute inset-0",
          activeView === "preview" ? "visible" : "invisible"
        )}>
          {isAndroid ? (
            <AndroidPreview projectId={projectId} />
          ) : (
            <PreviewView projectId={projectId} />
          )}
        </div>

        {isAndroid && (
          <>
            <div className={cn(
              "absolute inset-0",
              activeView === "emulator" ? "visible" : "invisible"
            )}>
              <EmulatorView projectId={projectId} />
            </div>
            <div className={cn(
              "absolute inset-0",
              activeView === "builds" ? "visible" : "invisible"
            )}>
              <BuildsView projectId={projectId} />
            </div>
            <div className={cn(
              "absolute inset-0",
              activeView === "devices" ? "visible" : "invisible"
            )}>
              <React.Suspense fallback={<div className="p-6">Loading Devices...</div>}>
                <DeviceManagerLazy projectId={projectId} />
              </React.Suspense>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
