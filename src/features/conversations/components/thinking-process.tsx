"use client";

import { useEffect, useState } from "react";
import { 
  BotIcon, 
  CheckCircle2Icon, 
  ChevronDownIcon, 
  ChevronUpIcon, 
  Loader2Icon, 
  SparklesIcon, 
  SquareIcon, 
  TerminalIcon 
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const PROCESS_STEPS = [
  { id: "context", label: "Scanning workspace & project files", detail: "Reading directory structure and file contents" },
  { id: "plan", label: "Synthesizing requirements & planning changes", detail: "Formulating execution plan and architecture" },
  { id: "execute", label: "Generating code & applying modifications", detail: "Invoking tools, writing components, and editing files" },
  { id: "finalize", label: "Finalizing response & verifying results", detail: "Wrapping up changes and formatting explanation" },
];

interface ThinkingProcessProps {
  onCancel?: () => void;
  className?: string;
}

export const ThinkingProcess = ({ onCancel, className }: ThinkingProcessProps) => {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Progress through steps based on time
    if (elapsedSeconds < 2) {
      setCurrentStepIndex(0);
    } else if (elapsedSeconds < 6) {
      setCurrentStepIndex(1);
    } else if (elapsedSeconds < 14) {
      setCurrentStepIndex(2);
    } else {
      setCurrentStepIndex(3);
    }
  }, [elapsedSeconds]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins > 0 ? `${mins}m ` : ""}${secs}s`;
  };

  const activeStep = PROCESS_STEPS[currentStepIndex];

  return (
    <div className={cn("w-full rounded-lg border border-primary/30 bg-gradient-to-b from-[#18181b] to-[#121214] p-3 shadow-lg", className)}>
      {/* Header bar */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-surface-bright/50">
        <div className="flex items-center gap-2">
          <div className="relative flex items-center justify-center size-6 rounded bg-primary/10 border border-primary/30 text-primary">
            <SparklesIcon className="size-3.5 animate-pulse text-[#ffd700]" />
            <span className="absolute -top-0.5 -right-0.5 flex size-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ffd700] opacity-75"></span>
              <span className="relative inline-flex rounded-full size-2 bg-[#ffd700]"></span>
            </span>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#ffd700] tracking-wide font-mono uppercase">
                Minutes Agent
              </span>
              <span className="text-[10px] text-muted-foreground bg-surface-container-high px-1.5 py-0.2 rounded border border-surface-bright font-mono">
                {formatTime(elapsedSeconds)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setExpanded(!expanded)}
            className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-surface-container transition-colors"
            title={expanded ? "Hide process steps" : "Show process steps"}
          >
            {expanded ? (
              <ChevronUpIcon className="size-3.5" />
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </Button>

          {onCancel && (
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              onClick={onCancel}
              className="h-6 px-2 text-[11px] font-mono border-destructive/40 text-destructive hover:bg-destructive/10 hover:border-destructive transition-all"
              title="Cancel processing"
            >
              <SquareIcon className="size-2.5 fill-current mr-1" />
              Stop
            </Button>
          )}
        </div>
      </div>

      {/* Current Active Step Banner */}
      <div className="mt-2.5 flex items-center gap-2.5 rounded bg-surface-container-low px-2.5 py-2 border border-surface-bright/40">
        <Loader2Icon className="size-4 animate-spin text-[#ffd700] shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-foreground truncate">
            {activeStep.label}
          </p>
          <p className="text-[11px] text-muted-foreground truncate">
            {activeStep.detail}
          </p>
        </div>
      </div>

      {/* Animated Glowing Progress Bar */}
      <div className="mt-2.5 h-1 w-full bg-surface-container-high rounded-full overflow-hidden">
        <div 
          className="h-full bg-gradient-to-r from-amber-500 via-[#ffd700] to-yellow-300 transition-all duration-700 ease-out shadow-[0_0_8px_rgba(255,215,0,0.5)]"
          style={{ width: `${Math.min(100, Math.max(15, ((currentStepIndex + 1) / PROCESS_STEPS.length) * 100))}%` }}
        />
      </div>

      {/* Expandable detailed steps */}
      {expanded && (
        <div className="mt-3 space-y-2 pt-2 border-t border-surface-bright/40 text-xs">
          {PROCESS_STEPS.map((step, idx) => {
            const isCompleted = idx < currentStepIndex;
            const isCurrent = idx === currentStepIndex;

            return (
              <div 
                key={step.id} 
                className={cn(
                  "flex items-start gap-2 p-1.5 rounded transition-all",
                  isCurrent && "bg-primary/5 border border-primary/20",
                  isCompleted && "opacity-75"
                )}
              >
                <div className="mt-0.5 shrink-0">
                  {isCompleted ? (
                    <CheckCircle2Icon className="size-3.5 text-emerald-400" />
                  ) : isCurrent ? (
                    <Loader2Icon className="size-3.5 animate-spin text-[#ffd700]" />
                  ) : (
                    <div className="size-3.5 rounded-full border border-surface-bright bg-surface-container" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className={cn(
                    "text-[11px] font-mono leading-tight",
                    isCompleted && "text-muted-foreground line-through decoration-muted-foreground/40",
                    isCurrent && "text-[#ffd700] font-semibold",
                    !isCompleted && !isCurrent && "text-muted-foreground"
                  )}>
                    {step.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
