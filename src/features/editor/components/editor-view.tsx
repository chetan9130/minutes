import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { useFile, useUpdateFile } from "@/features/projects/hooks/use-files";
import { useProject } from "@/features/projects/hooks/use-projects";
import { AndroidPreview } from "@/features/preview/components/android-preview";
import { Allotment } from "allotment";
import { Code, Columns, Layout, AlertTriangleIcon } from "lucide-react";
import { cn } from "@/lib/utils";

import { CodeEditor } from "./code-editor";
import { useEditor } from "../hooks/use-editor";
import { TopNavigation } from "./top-navigation";
import { FileBreadcrumbs } from "./file-breadcrumbs";
import { Id } from "../../../../convex/_generated/dataModel";

const DEBOUNCE_MS = 1500;

export const EditorView = ({ projectId }: { projectId: Id<"projects"> }) => {
  const { activeTabId } = useEditor(projectId);
  const activeFile = useFile(activeTabId);
  const project = useProject(projectId);
  const updateFile = useUpdateFile();
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const isAndroid = project?.projectType === "android";
  const isAndroidFile = isAndroid && activeFile && (
    activeFile.name.endsWith(".xml") || 
    activeFile.name.endsWith(".kt") || 
    activeFile.name.endsWith(".java")
  );

  const [previewMode, setPreviewMode] = useState<"code" | "split" | "design">("code");

  // Auto-set preview mode to split when an XML file is opened
  useEffect(() => {
    if (activeFile && activeFile.name.endsWith(".xml")) {
      setPreviewMode("split");
    } else {
      setPreviewMode("code");
    }
  }, [activeTabId, activeFile?.name]);

  const isActiveFileBinary = activeFile && activeFile.storageId;
  const isActiveFileText = activeFile && !activeFile.storageId;

  // Cleanup pending debounced updates on unmount or file change
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [activeTabId]);

  const editorContent = (
    <>
      {isActiveFileText && (
        <CodeEditor
          key={activeFile._id}
          fileName={activeFile.name}
          initialValue={activeFile.content}
          onChange={(content: string) => {
            if (timeoutRef.current) {
              clearTimeout(timeoutRef.current);
            }

            timeoutRef.current = setTimeout(() => {
              updateFile({ id: activeFile._id, content });
            }, DEBOUNCE_MS);
          }}
        />
      )}
      {isActiveFileBinary && (
        <div className="size-full flex items-center justify-center bg-[#0A0A0B]">
          <div className="flex flex-col items-center gap-4 max-w-md text-center p-6 border border-surface-bright bg-surface rounded-lg shadow-lg">
            <AlertTriangleIcon className="size-10 text-primary-fixed-dim animate-pulse" />
            <p className="text-sm font-body-md text-secondary leading-relaxed">
              The file is not displayed in the text editor because it is either binary or uses an unsupported text encoding.
            </p>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="h-full flex flex-col batcave-theme bg-surface-container-lowest text-on-surface">
      <div className="flex items-center justify-between border-b border-surface-bright bg-surface-container-lowest">
        <TopNavigation projectId={projectId} />
        {isAndroidFile && (
          <div className="flex items-center border-l border-surface-bright h-8.75 shrink-0 bg-[#0E0E10] px-2.5 gap-1 select-none">
            <button
              onClick={() => setPreviewMode("code")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer",
                previewMode === "code" 
                  ? "bg-[#6750A4] text-white shadow-sm" 
                  : "text-secondary hover:text-primary hover:bg-surface-container-high/40"
              )}
              title="Code Editor"
            >
              <Code className="size-3" />
              <span>Code</span>
            </button>
            <button
              onClick={() => setPreviewMode("split")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer",
                previewMode === "split" 
                  ? "bg-[#6750A4] text-white shadow-sm" 
                  : "text-secondary hover:text-primary hover:bg-surface-container-high/40"
              )}
              title="Split Code & UI Preview"
            >
              <Columns className="size-3" />
              <span>Split</span>
            </button>
            <button
              onClick={() => setPreviewMode("design")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer",
                previewMode === "design" 
                  ? "bg-[#6750A4] text-white shadow-sm" 
                  : "text-secondary hover:text-primary hover:bg-surface-container-high/40"
              )}
              title="Design Preview"
            >
              <Layout className="size-3" />
              <span>Design</span>
            </button>
          </div>
        )}
      </div>
      {activeTabId && <FileBreadcrumbs projectId={projectId} />}
      <div className="flex-1 min-h-0 bg-[#0A0A0B]">
        {!activeFile ? (
          <div className="size-full flex items-center justify-center bg-[#0A0A0B]">
            <Image
              src="/logo-scr.svg"
              alt="Minutes"
              width={50}
              height={50}
              className="opacity-25"
            />
          </div>
        ) : isAndroidFile && previewMode === "split" ? (
          <Allotment defaultSizes={[600, 400]}>
            <Allotment.Pane>
              <div className="h-full flex flex-col">
                {editorContent}
              </div>
            </Allotment.Pane>
            <Allotment.Pane>
              <AndroidPreview projectId={projectId} hideSidebar />
            </Allotment.Pane>
          </Allotment>
        ) : isAndroidFile && previewMode === "design" ? (
          <AndroidPreview projectId={projectId} hideSidebar />
        ) : (
          editorContent
        )}
      </div>
    </div>
  );
};