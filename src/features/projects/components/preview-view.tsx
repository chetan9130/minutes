"use client";

import { useState } from "react";
import { Allotment } from "allotment";
import {
  Loader2Icon,
  TerminalSquareIcon,
  AlertTriangleIcon,
  RefreshCwIcon,
} from "lucide-react";

import { useWebContainer } from "@/features/preview/hooks/use-webcontainer";
import { PreviewSettingsPopover } from "@/features/preview/components/preview-settings-popover";
import { PreviewTerminal } from "@/features/preview/components/preview-terminal";

import { Button } from "@/components/ui/button";

import { useProject } from "../hooks/use-projects";

import { Id } from "../../../../convex/_generated/dataModel";

export const PreviewView = ({ projectId }: { projectId: Id<"projects"> }) => {
  const project = useProject(projectId);
  const [showTerminal, setShowTerminal] = useState(true);

  const {
    status, previewUrl, error, restart, terminalOutput
  } = useWebContainer({
    projectId,
    enabled: true,
    settings: project?.settings,
  });

  const isLoading = status === "booting" || status === "installing";

  return (
    <div className="h-full flex flex-col batcave-theme bg-surface-container-lowest text-on-surface select-none font-body-md">
      <div className="h-8.75 flex items-center border-b border-surface-bright bg-surface shrink-0">
        <Button
          size="sm"
          variant="ghost"
          className="h-full rounded-none text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer"
          disabled={isLoading}
          onClick={restart}
          title="Restart container"
        >
          <RefreshCwIcon className="size-3.5" />
        </Button>

        <div className="flex-1 h-full flex items-center px-3 bg-[#0A0A0B] border-x border-surface-bright text-xs text-secondary truncate font-code-sm">
          {isLoading && (
            <div className="flex items-center gap-1.5 text-primary">
              <Loader2Icon className="size-3.5 animate-spin" />
              {status === "booting" ? "Starting..." : "Installing..."}
            </div>
          )}
          {previewUrl && <span className="truncate text-secondary/80">{previewUrl}</span>}
          {!isLoading && !previewUrl && !error && <span>Ready to preview</span>}
        </div>

        <Button
          size="sm"
          variant="ghost"
          className="h-full rounded-none text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer"
          title="Toggle terminal"
          onClick={() => setShowTerminal((value) => !value)}
        >
          <TerminalSquareIcon className="size-3.5" />
        </Button>
        <PreviewSettingsPopover
          projectId={projectId}
          initialValues={project?.settings}
          onSave={restart}
        />
      </div>

      <div className="flex-1 min-h-0">
        <Allotment vertical>
          <Allotment.Pane>
            {error && (
              <div className="size-full flex items-center justify-center text-secondary bg-[#0A0A0B]">
                <div className="flex flex-col items-center gap-4 max-w-md mx-auto text-center p-6 border border-surface-bright bg-surface rounded-lg shadow-lg font-body-md">
                  <AlertTriangleIcon className="size-8 text-primary-fixed-dim animate-pulse" />
                  <p className="text-sm font-medium text-on-surface leading-relaxed">{error}</p>
                  <Button 
                    size="sm" 
                    className="border border-surface-bright bg-surface-container text-secondary hover:text-primary hover:bg-surface-container-high cursor-pointer transition-all mt-2" 
                    onClick={restart}
                  >
                    <RefreshCwIcon className="size-4 mr-1.5" />
                    Restart
                  </Button>
                </div>
              </div>
            )}

            {isLoading && !error && (
              <div className="size-full flex items-center justify-center text-secondary bg-[#0A0A0B]">
                <div className="flex flex-col items-center gap-3 max-w-md mx-auto text-center p-6 font-body-md">
                  <Loader2Icon className="size-8 animate-spin text-primary-container" />
                  <p className="text-sm font-medium text-secondary">Installing...</p>
                </div>
              </div>
            )}

            {previewUrl && (
              <iframe
                src={previewUrl}
                className="size-full border-0 bg-white"
                title="Preview"
              />
            )}
          </Allotment.Pane>

          {showTerminal && (
            <Allotment.Pane minSize={100} maxSize={500} preferredSize={200}>
              <div className="h-full flex flex-col bg-[#0A0A0B] border-t border-surface-bright">
                <div className="h-7 flex items-center px-3 text-xs gap-1.5 text-secondary border-b border-surface-bright bg-surface shrink-0 font-label-md uppercase tracking-wider">
                  <TerminalSquareIcon className="size-3.5 text-primary" />
                  Terminal
                </div>
                <PreviewTerminal output={terminalOutput} />
              </div>
            </Allotment.Pane>
          )}
        </Allotment>
      </div>
    </div>
  );
};