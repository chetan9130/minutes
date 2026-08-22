"use client";

import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { Allotment } from "allotment";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { toast } from "sonner";
import { 
  Smartphone, 
  Play, 
  Square, 
  RotateCw, 
  Download, 
  Terminal, 
  Trash2, 
  Wifi, 
  Battery, 
  Zap, 
  Clock, 
  Search, 
  Filter, 
  ArrowLeft, 
  Circle, 
  Square as NavSquare,
  ChevronLeft,
  Loader,
  RefreshCw,
  Eye,
  Sliders,
  AlertCircle,
  Sun,
  Moon,
  Info
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useFiles } from "@/features/projects/hooks/use-files";

interface EmulatorViewProps {
  projectId: Id<"projects">;
  compact?: boolean;
}

export const EmulatorView = ({ projectId, compact = false }: EmulatorViewProps) => {
  const session = useQuery(api.emulator.getEmulatorSession, { projectId });
  const startSessionMutation = useMutation(api.emulator.createEmulatorSession);
  const clearLogsMutation = useMutation(api.emulator.clearEmulatorLogs);
  const builds = useQuery(api.android.getBuilds, { projectId });

  const [deviceModel, setDeviceModel] = useState("Pixel 8 Pro");
  const [androidVersion, setAndroidVersion] = useState("Android 14");
  const [searchQuery, setSearchQuery] = useState("");
  const [minLogLevel, setMinLogLevel] = useState("verbose");
  const [isLandscape, setIsLandscape] = useState(false);
  const [themeMode, setThemeMode] = useState<"dark" | "light">("dark");
  const [activeAppPackage, setActiveAppPackage] = useState<string | null>(null);
  
  // Interactive UI Simulation State
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const projectFiles = useFiles(projectId);
  const [parsedElements, setParsedElements] = useState<any[]>([]);
  const [previewingSource, setPreviewingSource] = useState<string>("");

  const [screenFrame, setScreenFrame] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Setup WebSocket connection to real Android Runtime Service
  useEffect(() => {
    if (!session || (session.status !== "running" && session.status !== "booting")) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setScreenFrame(null);
      return;
    }

    const wsUrl = `ws://localhost:3001/api/emulator/stream?session=${session.sessionId}&project=${projectId}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.binaryType = "blob";

    ws.onmessage = async (event) => {
      if (event.data instanceof Blob) {
        const url = URL.createObjectURL(event.data);
        setScreenFrame((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [session?.status, session?.sessionId, projectId]);

  // Clean up remaining object URL on unmount
  useEffect(() => {
    return () => {
      if (screenFrame) {
        URL.revokeObjectURL(screenFrame);
      }
    };
  }, [screenFrame]);

  // Input Handlers for real emulator screen streaming
  const handleMouseDown = (e: React.MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1080);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 2400);
    dragStartRef.current = { x, y, time: Date.now() };
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!dragStartRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1080);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 2400);

    const dx = x - dragStartRef.current.x;
    const dy = y - dragStartRef.current.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const duration = Date.now() - dragStartRef.current.time;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      if (dist < 10) {
        // Tap
        wsRef.current.send(
          JSON.stringify({
            type: "touch",
            action: "down",
            x: dragStartRef.current.x,
            y: dragStartRef.current.y,
          })
        );
      } else {
        // Swipe/Drag
        wsRef.current.send(
          JSON.stringify({
            type: "touch",
            action: "swipe",
            x1: dragStartRef.current.x,
            y1: dragStartRef.current.y,
            x2: x,
            y2: y,
            duration: Math.max(100, duration),
          })
        );
      }
    }
    dragStartRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

    if (e.key === "Backspace") {
      wsRef.current.send(JSON.stringify({ type: "keyEvent", keyCode: "67" }));
      e.preventDefault();
    } else if (e.key === "Enter") {
      wsRef.current.send(JSON.stringify({ type: "keyEvent", keyCode: "66" }));
      e.preventDefault();
    } else if (e.key === "Escape") {
      wsRef.current.send(JSON.stringify({ type: "keyEvent", keyCode: "4" }));
      e.preventDefault();
    } else if (e.key.length === 1) {
      wsRef.current.send(JSON.stringify({ type: "typeText", text: e.key }));
      e.preventDefault();
    }
  };

  const handleToggleLandscape = () => {
    const nextLandscape = !isLandscape;
    setIsLandscape(nextLandscape);
    
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "rotate", landscape: nextLandscape }));
    }
  };

  // Tag matcher for XML
  const parseXmlLayout = (xmlContent: string) => {
    const cleanXml = xmlContent.replace(/<!--[\s\S]*?-->/g, ""); // strip comments
    const elements: any[] = [];
    
    // Tag matching regex
    const tagRegex = /<([a-zA-Z0-9_.]+)([^>]*?)(\/>|>([\s\S]*?)<\/([a-zA-Z0-9_.]+)>)/g;
    
    let match;
    while ((match = tagRegex.exec(cleanXml)) !== null) {
      const tagName = match[1];
      const attributesRaw = match[2];
      const innerContent = match[4] || "";

      const attrs: { [key: string]: string } = {};
      const attrRegex = /([a-zA-Z0-9_:]+)="([^"]*?)"/g;
      let attrMatch;
      while ((attrMatch = attrRegex.exec(attributesRaw)) !== null) {
        attrs[attrMatch[1]] = attrMatch[2];
      }

      // Parse immediate children recursively
      let children: any[] = [];
      if (innerContent.trim()) {
        const childRegex = /<([a-zA-Z0-9_.]+)([^>]*?)(\/>|(?=>))/g;
        let childMatch;
        while ((childMatch = childRegex.exec(innerContent)) !== null) {
          const cName = childMatch[1];
          const cAttrsRaw = childMatch[2];
          const cAttrs: { [key: string]: string } = {};
          let cattrMatch;
          while ((cattrMatch = attrRegex.exec(cAttrsRaw)) !== null) {
            cAttrs[cattrMatch[1]] = cattrMatch[2];
          }
          children.push({ type: cName, attrs: cAttrs, children: [] });
        }
      }

      elements.push({
        type: tagName,
        attrs,
        children
      });
    }

    setParsedElements(elements);
  };

  const parseComposeScreen = (ktContent: string) => {
    const matches: { index: number; el: any }[] = [];
    let match;

    // Find all Texts: Text("...") or Text(text = "...")
    const textPattern = /Text\s*\(\s*(?:[\s\S]*?text\s*=\s*)?["']([^"']+)["']/g;
    while ((match = textPattern.exec(ktContent)) !== null) {
      // Find parent context to see if it's inside a Button or OutlinedTextField to avoid double adding
      const beforeStr = ktContent.substring(Math.max(0, match.index - 50), match.index);
      const isInsideLabel = beforeStr.includes("label") || beforeStr.includes("placeholder");
      const isInsideButton = beforeStr.includes("Button");
      
      if (!isInsideLabel && !isInsideButton) {
        // Try to match optional fontSize or color in the vicinity
        const subContent = ktContent.substring(match.index, match.index + 200);
        const fontSizeMatch = subContent.match(/fontSize\s*=\s*([0-9]+)\.sp/);
        const size = fontSizeMatch ? fontSizeMatch[1] : "16";
        const colorMatch = subContent.match(/color\s*=\s*Color\.([A-Z]+)/) || subContent.match(/color\s*=\s*MaterialTheme\.colorScheme\.([a-zA-Z0-9_]+)/);
        const colorType = colorMatch ? colorMatch[1] : "primary";

        matches.push({
          index: match.index,
          el: { type: "Text", attrs: { text: match[1], fontSize: size, color: colorType } }
        });
      }
    }

    // Find all Buttons: Button(...) { Text("...") }
    const btnPattern = /Button\s*\(/g;
    while ((match = btnPattern.exec(ktContent)) !== null) {
      const subContent = ktContent.substring(match.index, match.index + 350);
      const textMatch = subContent.match(/Text\s*\(\s*(?:[\s\S]*?text\s*=\s*)?["']([^"']+)["']/);
      const label = textMatch ? textMatch[1] : "Button";
      matches.push({
        index: match.index,
        el: { type: "Button", attrs: { text: label } }
      });
    }

    // Find all OutlinedTextFields / TextFields
    const inputPattern = /(?:OutlinedTextField|TextField)\s*\(/g;
    while ((match = inputPattern.exec(ktContent)) !== null) {
      const subContent = ktContent.substring(match.index, match.index + 400);
      const labelMatch = subContent.match(/label\s*=\s*\{[\s\S]*?Text\s*\(\s*["']([^"']+)["']/);
      const label = labelMatch ? labelMatch[1] : "Input Field";
      matches.push({
        index: match.index,
        el: { type: "OutlinedTextField", attrs: { label, value: "" } }
      });
    }

    // Find all Spacers
    const spacerPattern = /Spacer\s*\([\s\S]*?height\s*\(\s*([0-9]+)\.dp/g;
    while ((match = spacerPattern.exec(ktContent)) !== null) {
      matches.push({
        index: match.index,
        el: { type: "Spacer", attrs: { height: match[1] } }
      });
    }

    // Sort by index to retain layout ordering
    matches.sort((a, b) => a.index - b.index);
    const sorted = matches.map(m => m.el);

    setParsedElements(sorted.length > 0 ? sorted : [
      { type: "Text", attrs: { text: "Hello Developer! Welcome to your fresh Kotlin-based Android project.", fontSize: "16", color: "primary" } }
    ]);
  };

  useEffect(() => {
    if (activeAppPackage !== "app.minutes.ide" || !projectFiles) {
      setParsedElements([]);
      setPreviewingSource("");
      return;
    }

    // Try to find the best file to render for the custom app
    // 1. Check MainActivity.kt
    let targetFile = projectFiles.find(f => f.name === "MainActivity.kt" && f.type === "file");
    
    // 2. Check MainActivity.java
    if (!targetFile) {
      targetFile = projectFiles.find(f => f.name === "MainActivity.java" && f.type === "file");
    }

    // 3. Check any other Activity file or screen file
    if (!targetFile) {
      targetFile = projectFiles.find(f => (f.name.toLowerCase().includes("activity") || f.name.toLowerCase().includes("screen")) && f.type === "file" && (f.name.endsWith(".kt") || f.name.endsWith(".java")));
    }

    // 4. Check main layout xml
    if (!targetFile) {
      targetFile = projectFiles.find(f => f.name.toLowerCase() === "activity_main.xml" && f.type === "file");
    }

    // 5. Check any layout xml
    if (!targetFile) {
      targetFile = projectFiles.find(f => f.name.endsWith(".xml") && f.type === "file" && f.content?.includes("layout"));
    }

    if (!targetFile || !targetFile.content) {
      setParsedElements([]);
      setPreviewingSource("");
      return;
    }

    try {
      const name = targetFile.name.toLowerCase();
      if (name.endsWith(".xml")) {
        setPreviewingSource(targetFile.name);
        parseXmlLayout(targetFile.content);
      } else if (name.endsWith(".kt")) {
        const layoutMatch = targetFile.content.match(/setContentView\s*\(\s*R\s*\.\s*layout\s*\.\s*([a-zA-Z0-9_]+)\s*\)/);
        if (layoutMatch) {
          const layoutName = `${layoutMatch[1]}.xml`;
          const layoutFile = projectFiles.find(f => f.name.toLowerCase() === layoutName.toLowerCase() && f.type === "file");
          if (layoutFile && layoutFile.content) {
            setPreviewingSource(`${layoutName} (linked from ${targetFile.name})`);
            parseXmlLayout(layoutFile.content);
          } else {
            setParsedElements([]);
            setPreviewingSource("");
          }
        } else {
          setPreviewingSource(targetFile.name);
          parseComposeScreen(targetFile.content);
        }
      } else if (name.endsWith(".java")) {
        const layoutMatch = targetFile.content.match(/setContentView\s*\(\s*R\s*\.\s*layout\s*\.\s*([a-zA-Z0-9_]+)\s*\)/);
        if (layoutMatch) {
          const layoutName = `${layoutMatch[1]}.xml`;
          const layoutFile = projectFiles.find(f => f.name.toLowerCase() === layoutName.toLowerCase() && f.type === "file");
          if (layoutFile && layoutFile.content) {
            setPreviewingSource(`${layoutName} (linked from ${targetFile.name})`);
            parseXmlLayout(layoutFile.content);
          } else {
            setParsedElements([]);
            setPreviewingSource("");
          }
        } else {
          setParsedElements([]);
          setPreviewingSource("");
        }
      }
    } catch (err) {
      console.error("Error parsing emulator app screen:", err);
      setParsedElements([]);
      setPreviewingSource("");
    }
  }, [activeAppPackage, projectFiles]);

  const renderXmlWidget = (widget: any, index: number): React.ReactNode => {
    const { type, attrs, children } = widget;
    const cleanType = type.substring(type.lastIndexOf(".") + 1);

    const padding = attrs["android:padding"] ? "p-4" : "p-0";

    switch (cleanType) {
      case "LinearLayout": {
        const orientation = attrs["android:orientation"] === "horizontal" ? "flex-row" : "flex-col";
        return (
          <div key={index} className={`flex ${orientation} ${padding} gap-4 w-full animate-fade-in`}>
            {children.map((child: any, cidx: number) => renderXmlWidget(child, cidx))}
          </div>
        );
      }
      case "ConstraintLayout":
      case "RelativeLayout":
      case "FrameLayout":
        return (
          <div key={index} className={`relative w-full h-full flex flex-col ${padding} gap-4 animate-fade-in`}>
            {children.length > 0 
              ? children.map((child: any, cidx: number) => renderXmlWidget(child, cidx))
              : <p className="text-[10px] text-secondary text-center opacity-40 italic">Empty ViewGroup ({cleanType})</p>
            }
          </div>
        );
      case "TextView": {
        const text = attrs["android:text"] || "TextView";
        const textStyle = attrs["android:textStyle"] === "bold" ? "font-bold text-base" : "text-sm";
        return (
          <span key={index} className={`block ${textStyle} text-on-surface truncate`}>
            {text}
          </span>
        );
      }
      case "Button": {
        const text = attrs["android:text"] || "Button";
        return (
          <button key={index} className="w-full bg-[#6750A4] text-white py-2.5 px-4 rounded-full text-xs font-semibold hover:bg-[#6750A4]/95 transition-all shadow-[0_2px_4px_rgba(103,80,164,0.2)]">
            {text}
          </button>
        );
      }
      case "EditText": {
        const hint = attrs["android:hint"] || "Enter text...";
        return (
          <input key={index} readOnly placeholder={hint} className="w-full border border-surface-bright bg-surface/40 px-3.5 py-2.5 text-xs rounded-lg text-on-surface outline-none placeholder:text-secondary/50 focus:border-primary-container" />
        );
      }
      case "RecyclerView":
        return (
          <div key={index} className="w-full flex flex-col gap-2 p-1 border border-surface-bright border-dashed rounded-lg">
            <span className="text-[9px] text-secondary opacity-50 uppercase tracking-widest pl-1 font-bold">RecyclerView</span>
            {[1, 2, 3].map((item) => (
              <div key={item} className="p-3 bg-surface/30 border border-surface-bright/60 rounded-md flex items-center gap-3">
                <div className="size-8 rounded-full bg-primary-container/20 flex items-center justify-center text-[10px] text-primary font-bold">
                  {item}
                </div>
                <div>
                  <h6 className="text-xs font-bold text-on-surface">Layout Card Item {item}</h6>
                  <p className="text-[9px] text-secondary opacity-60">Java compile telemetry {item}</p>
                </div>
              </div>
            ))}
          </div>
        );
      default:
        return (
          <div key={index} className="p-2.5 border border-surface-bright bg-surface-container rounded text-xs text-secondary italic">
            Widget: {cleanType}
          </div>
        );
    }
  };

  const renderComposeWidget = (widget: any, index: number): React.ReactNode => {
    const { type, attrs, children } = widget;

    switch (type) {
      case "Column":
        return (
          <div key={index} className="flex flex-col gap-4 w-full p-1 animate-fade-in">
            {children.map((child: any, cidx: number) => renderComposeWidget(child, cidx))}
          </div>
        );
      case "Row":
        return (
          <div key={index} className="flex flex-row items-center gap-4 w-full p-1 animate-fade-in">
            {children.map((child: any, cidx: number) => renderComposeWidget(child, cidx))}
          </div>
        );
      case "Card":
        return (
          <div key={index} className={cn("w-full border p-4 rounded-xl shadow-md", themeMode === "dark" ? "bg-[#1b1b1f] border-surface-bright/70" : "bg-white border-black/10")}>
            {children && children.length > 0 ? (
              children.map((child: any, cidx: number) => renderComposeWidget(child, cidx))
            ) : (
              <span className="text-xs text-secondary opacity-50">Compose Layout Card</span>
            )}
          </div>
        );
      case "Text": {
        const text = attrs.text || "";
        const sizeClass = parseInt(attrs.fontSize) > 20 ? "text-lg font-bold text-primary" : "text-xs text-on-surface";
        return (
          <p key={index} className={`${sizeClass} leading-normal`}>
            {text}
          </p>
        );
      }
      case "Button":
        return (
          <button key={index} className="w-full bg-[#6750A4] text-white py-2.5 px-4 rounded-full text-xs font-semibold shadow hover:opacity-90 transition-opacity">
            {attrs.text || "Action"}
          </button>
        );
      case "OutlinedTextField":
        return (
          <div key={index} className="w-full space-y-1">
            <span className="text-[9px] text-secondary opacity-75">{attrs.label}</span>
            <input key={index} readOnly value={attrs.value || ""} placeholder={attrs.label} className="w-full border border-surface-bright bg-surface/50 px-3.5 py-2.5 text-xs rounded-lg text-on-surface outline-none" />
          </div>
        );
      case "Spacer": {
        const height = parseInt(attrs.height) || 8;
        return <div key={index} style={{ height: `${height * 2.5}px` }} className="w-full" />;
      }
      default:
        return null;
    }
  };

  const logs = useQuery(api.emulator.getEmulatorLogs, {
    projectId,
    sessionId: session?.sessionId ?? "",
    minLevel: minLogLevel,
    searchQuery: searchQuery !== "" ? searchQuery : undefined,
  });

  const logsEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll Logcat
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs?.length]);

  const handleStartEmulator = async () => {
    try {
      const { sessionId } = await startSessionMutation({
        projectId,
        emulatorType: deviceModel,
        androidVersion,
      });

      // Call Unified API route to trigger Inngest start
      await fetch("/api/android/emulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start",
          projectId,
          sessionId,
          emulatorType: deviceModel,
          androidVersion,
        }),
      });

      toast.success("Android emulator starting...");
    } catch {
      toast.error("Failed to start emulator session.");
    }
  };

  const handleStopEmulator = async () => {
    if (!session) return;
    try {
      await fetch("/api/android/emulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "stop",
          projectId,
          sessionId: session.sessionId,
        }),
      });
      toast.info("Emulator shutdown initiated.");
    } catch {
      toast.error("Failed to stop emulator.");
    }
  };

  const handleRestartEmulator = async () => {
    if (!session) return;
    try {
      await fetch("/api/android/emulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restart",
          projectId,
          sessionId: session.sessionId,
          emulatorType: session.emulatorType,
          androidVersion: session.androidVersion,
        }),
      });
      toast.success("Warm reboot initiated.");
    } catch {
      toast.error("Failed to restart emulator.");
    }
  };

  const handleInstallLatestAPK = async () => {
    if (!session) return;
    const latestBuild = builds?.find(b => b.status === "completed" && b.buildType === "debug_apk");
    if (!latestBuild) {
      toast.error("No completed Debug APK build found to install. Please build the APK first.");
      return;
    }

    try {
      await fetch("/api/android/emulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "installApk",
          projectId,
          sessionId: session.sessionId,
          buildId: latestBuild._id,
        }),
      });
      setActiveAppPackage("app.minutes.ide");
      toast.success("Installing and launching latest build...");
    } catch {
      toast.error("APK installation failed.");
    }
  };

  const handleClearLogs = async () => {
    if (!session) return;
    try {
      await clearLogsMutation({
        projectId,
        sessionId: session.sessionId,
      });
      toast.info("Logcat logs cleared.");
    } catch {
      toast.error("Failed to clear logs.");
    }
  };

  // Helper to render interactive Android screens inside the device viewport
  const renderInteractiveAppScreen = () => {
    // Check if real stream is available from the running emulator
    if (session?.status === "running") {
      return (
        <div 
          className="size-full flex flex-col items-center justify-center bg-black overflow-hidden relative outline-none"
          tabIndex={0}
          onKeyDown={handleKeyDown}
        >
          {screenFrame ? (
            <img
              src={screenFrame}
              alt="Emulator Stream"
              className="max-w-full max-h-full object-contain cursor-pointer select-none"
              style={{ pointerEvents: "auto" }}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <Loader className="size-8 animate-spin text-primary-container" />
              <p className="text-xs text-secondary">Awaiting emulator stream...</p>
            </div>
          )}
        </div>
      );
    }

    // If we have launched the app, render a simulated visual preview
    if (activeAppPackage === "app.minutes.ide") {
      if (parsedElements.length > 0) {
        return (
          <div className="size-full flex flex-col p-5 overflow-y-auto">
            <div className="w-full flex flex-col gap-4">
              {parsedElements.map((el, index) => {
                const isXml = previewingSource.toLowerCase().includes(".xml");
                if (isXml) {
                  return renderXmlWidget(el, index);
                } else {
                  return renderComposeWidget(el, index);
                }
              })}
            </div>
            {previewingSource && (
              <div className="mt-6 px-3 py-1 bg-surface-container border border-surface-bright rounded text-[9px] text-secondary font-code-sm shadow-sm animate-fade-in self-center">
                Running: {previewingSource}
              </div>
            )}
          </div>
        );
      }

      if (isLoggedIn) {
        return (
          <div className={cn("flex flex-col items-center justify-center h-full text-center animate-fade-in", compact ? "p-3 space-y-3" : "p-6 space-y-4")}>
            <CheckCircleIcon className={cn(compact ? "size-10" : "size-16", "text-emerald-400")} />
            <h3 className={cn(compact ? "text-sm" : "text-lg", "font-bold")}>Access Granted</h3>
            <p className="text-xs opacity-70">Logged in as {loginEmail}</p>
            <div className="w-full bg-surface/30 p-3 rounded-lg border border-surface-bright/50 text-left space-y-2">
              <span className="text-[10px] text-primary uppercase font-bold block">Telemetry Status</span>
              <p className="text-[10px] text-secondary">Virtual device system health: Nominal</p>
              <p className="text-[10px] text-secondary">Virt-GPU Framebuffer: 60 FPS</p>
            </div>
            <button 
              onClick={() => {
                setIsLoggedIn(false);
                setLoginPassword("");
              }}
              className={cn("bg-primary-container text-on-primary rounded-full font-semibold hover:opacity-90", compact ? "px-3 py-1.5 text-[10px]" : "px-4 py-2 text-xs")}
            >
              Sign Out
            </button>
          </div>
        );
      }

      return (
        <div className={cn("flex flex-col justify-center h-full animate-fade-in", compact ? "p-3 space-y-4" : "p-5 space-y-6")}>
          <div className="text-center space-y-1">
            <Smartphone className={cn(compact ? "size-8" : "size-12", "mx-auto text-[#6750A4]")} />
            <h2 className={cn(compact ? "text-sm" : "text-xl", "font-bold tracking-wide")}>Developer Sandbox</h2>
            <p className={cn(compact ? "text-[9px]" : "text-xs", "opacity-60")}>Authentication handshakes via LiveData</p>
          </div>

          <div className={cn("space-y-4", compact && "space-y-2.5")}>
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-bold tracking-wider opacity-60">Email Address</label>
              <input 
                type="email" 
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="developer@minutes.ide"
                className={cn("w-full border border-surface-bright bg-surface/50 rounded-lg outline-none", compact ? "px-3 py-1.5 text-[10px]" : "px-3.5 py-2 text-xs")}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-bold tracking-wider opacity-60">Password</label>
              <input 
                type="password" 
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className={cn("w-full border border-surface-bright bg-surface/50 rounded-lg outline-none", compact ? "px-3 py-1.5 text-[10px]" : "px-3.5 py-2 text-xs")}
              />
            </div>

            <button 
              onClick={() => {
                if (loginEmail && loginPassword.length >= 6) {
                  setIsLoggedIn(true);
                  toast.success(`Success: Authenticated as ${loginEmail}`);
                } else {
                  toast.error("Error: Please provide a valid email and 6+ digit password.");
                }
              }}
              className={cn("w-full bg-[#6750A4] text-white rounded-full font-semibold hover:opacity-95 transition-opacity", compact ? "py-2 text-[10px]" : "py-2.5 text-xs")}
            >
              Login to Console
            </button>
          </div>
        </div>
      );
    }

    // Default System Home Launcher
    return (
      <div className="h-full flex flex-col justify-between p-4">
        {/* App list grid */}
        <div className="grid grid-cols-4 gap-4 pt-6">
          <div className="flex flex-col items-center gap-1 cursor-pointer">
            <div className="size-11 rounded-2xl bg-gradient-to-tr from-blue-500 to-sky-400 flex items-center justify-center shadow-md">
              <Wifi className="size-5 text-white" />
            </div>
            <span className="text-[9px] font-semibold text-center truncate w-full">Browser</span>
          </div>

          <div className="flex flex-col items-center gap-1 cursor-pointer">
            <div className="size-11 rounded-2xl bg-gradient-to-tr from-gray-700 to-slate-500 flex items-center justify-center shadow-md">
              <Sliders className="size-5 text-white" />
            </div>
            <span className="text-[9px] font-semibold text-center truncate w-full">Settings</span>
          </div>

          {/* User's compiled App */}
          <div 
            onClick={() => setActiveAppPackage("app.minutes.ide")}
            className="flex flex-col items-center gap-1 cursor-pointer group"
          >
            <div className="size-11 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center shadow-md group-hover:scale-105 transition-transform border border-white/10">
              <Smartphone className="size-5 text-white" />
            </div>
            <span className="text-[9px] font-bold text-center truncate w-full text-primary-container">Sandbox App</span>
          </div>
        </div>

        {/* Hotbar */}
        <div className="bg-white/5 border border-white/5 p-2 rounded-2xl flex items-center justify-around mb-2">
          <div className="size-10 rounded-xl bg-sky-500/20 flex items-center justify-center">
            <Wifi className="size-5 text-sky-300" />
          </div>
          <div 
            onClick={() => setActiveAppPackage("app.minutes.ide")}
            className="size-10 rounded-xl bg-purple-500/20 flex items-center justify-center cursor-pointer"
          >
            <Smartphone className="size-5 text-purple-300" />
          </div>
        </div>
      </div>
    );
  };

  if (compact) {
    return (
      <div className="size-full flex flex-col bg-[#0A0A0B] text-[#e5e2e3] font-body-md select-none overflow-y-auto p-4 items-center">
        {/* Compact header toolbar */}
        <div className="w-full flex items-center justify-between mb-4 border-b border-surface-bright pb-2 shrink-0">
          <span className="font-bold text-[10px] uppercase tracking-wider text-primary flex items-center gap-1.5">
            <Smartphone className="size-3.5" />
            Device Simulator
          </span>
          <div className="flex gap-1.5">
            {!session || session.status === "stopped" || session.status === "failed" ? (
              <button 
                onClick={handleStartEmulator}
                className="bg-primary-container hover:bg-primary-container/90 text-on-primary text-[9px] font-bold py-1 px-2.5 rounded flex items-center gap-1 cursor-pointer transition-all shadow-sm"
              >
                <Play className="size-3" />
                Start
              </button>
            ) : (
              <>
                <button 
                  onClick={handleInstallLatestAPK}
                  disabled={session.status !== "running"}
                  className="bg-primary hover:opacity-95 text-white disabled:opacity-50 disabled:cursor-not-allowed text-[9px] font-bold py-1 px-2.5 rounded flex items-center gap-1 cursor-pointer transition-all border border-primary-container/20 shadow-sm"
                >
                  <Download className="size-3" />
                  Install APK
                </button>
                <button 
                  onClick={handleRestartEmulator}
                  className="bg-surface hover:bg-surface-container-high border border-surface-bright text-[9px] font-bold py-1 px-2 rounded flex items-center gap-1 cursor-pointer transition-all"
                  title="Warm Reboot"
                >
                  <RefreshCw className="size-3 text-secondary" />
                </button>
                <button 
                  onClick={handleStopEmulator}
                  className="bg-error/10 hover:bg-error/15 text-error border border-error/20 text-[9px] font-bold py-1 px-2 rounded flex items-center gap-1 cursor-pointer transition-all"
                  title="Power Off"
                >
                  <Square className="size-3" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Compact Phone Bezel */}
        <div className={cn(
          "rounded-[32px] border-[8px] border-[#2b2b2e] bg-[#121214] flex flex-col relative overflow-hidden shadow-[0_15px_35px_rgba(0,0,0,0.8)] transition-all duration-300 shrink-0",
          isLandscape ? "w-full max-w-[480px] aspect-[2/1]" : "w-full max-w-[240px] aspect-[1/2]"
        )}>
          {/* Glossy Overlay */}
          <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/10 pointer-events-none z-40" />

          {/* Notch */}
          {!isLandscape && (
            <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-16 h-3 rounded-full bg-black z-50 flex items-center justify-center border border-white/5">
              <div className="size-1 rounded-full bg-[#222] mr-3" />
              <div className="w-4 h-0.5 rounded-full bg-[#111]" />
            </div>
          )}

          {/* Status Bar */}
          <div className={cn(
            "h-6 px-4 pt-1 flex items-center justify-between text-[8px] font-semibold select-none z-35",
            themeMode === "dark" ? "bg-[#121214] text-white" : "bg-white text-black border-b border-surface-bright/20"
          )}>
            <span>12:00</span>
            <div className="flex items-center gap-1">
              <Wifi className="size-2.5 text-primary-container" />
              <div className="flex items-center gap-0.5">
                <Battery className="size-2.5 text-emerald-400" />
              </div>
            </div>
          </div>

          {/* Screen Body */}
          <div className={cn(
            "flex-1 flex flex-col overflow-y-auto select-text",
            themeMode === "dark" ? "bg-[#121214] text-[#E3E2E6]" : "bg-[#FEF7FF] text-[#1C1B1F]"
          )}>
            {!session || session.status === "stopped" || session.status === "failed" ? (
              <div className="size-full flex flex-col items-center justify-center text-center p-3 space-y-2">
                <Smartphone className="size-8 text-secondary opacity-35" />
                <p className="text-[10px] text-secondary leading-normal">
                  Emulator is powered off
                </p>
              </div>
            ) : session.status === "starting" ? (
              <div className="size-full flex flex-col items-center justify-center text-center p-3 space-y-3">
                <Loader className="size-6 animate-spin text-primary-container" />
                <p className="text-[10px] text-secondary/90 font-medium">
                  Starting nodes...
                </p>
              </div>
            ) : session.status === "booting" ? (
              <div className="size-full flex flex-col items-center justify-center text-center p-3 space-y-3 bg-black">
                <div className="text-white text-sm font-bold tracking-widest animate-pulse">
                  G O O G L E
                </div>
                <div className="w-20 h-0.75 bg-white/10 rounded overflow-hidden">
                  <div className="w-10 h-full bg-primary-container animate-infinite-slide" />
                </div>
              </div>
            ) : (
              renderInteractiveAppScreen()
            )}
          </div>

          {/* Soft Nav Buttons */}
          <div className={cn(
            "h-7 flex items-center justify-center gap-10 border-t z-35",
            themeMode === "dark" ? "bg-[#121214] border-surface-bright/10 text-white/30" : "bg-[#FEF7FF] border-surface-bright/20 text-black/20"
          )}>
            <button 
              onClick={() => {
                if (activeAppPackage) {
                  setActiveAppPackage(null);
                }
              }}
              className="hover:text-primary transition-colors cursor-pointer"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <button 
              onClick={() => {
                setActiveAppPackage(null);
              }}
              className="hover:text-primary transition-colors cursor-pointer"
            >
              <Circle className="size-3" />
            </button>
            <button className="hover:text-primary transition-colors cursor-pointer">
              <NavSquare className="size-2.5" />
            </button>
          </div>
        </div>

        {/* Small display details */}
        {session && session.status === "running" && (
          <div className="flex gap-2 mt-3">
            <button 
              onClick={handleToggleLandscape}
              className="px-2.5 py-0.5 bg-surface border border-surface-bright rounded text-[9px] text-secondary flex items-center gap-1 cursor-pointer hover:text-primary"
            >
              <RotateCw className="size-2.5" />
              Rotate
            </button>
            <button 
              onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
              className="px-2.5 py-0.5 bg-surface border border-surface-bright rounded text-[9px] text-secondary flex items-center gap-1 cursor-pointer hover:text-primary"
            >
              <RefreshCw className="size-2.5" />
              Theme
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="size-full bg-[#0A0A0B] text-[#e5e2e3] font-body-md select-none overflow-hidden">
      <Allotment vertical defaultSizes={[550, 250]}>
        {/* Upper Area: Emulator & Controls */}
        <Allotment.Pane minSize={200} preferredSize={500}>
          <div className="h-full flex flex-col md:flex-row min-h-0">
            
            {/* Controls Sidebar (Left) */}
            <div className="w-full md:w-64 bg-[#0E0E10] border-r border-surface-bright p-4 flex flex-col gap-4 shrink-0">
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-primary" />
                <span className="font-bold text-xs uppercase tracking-wider text-primary">Virtual Device Manager</span>
              </div>

              {!session || session.status === "stopped" || session.status === "failed" ? (
                // Start controls
                <div className="space-y-4 pt-2">
                  <div className="space-y-1">
                    <label className="text-[10px] text-secondary font-label-md uppercase tracking-wider">Device Model</label>
                    <select 
                      value={deviceModel}
                      onChange={(e) => setDeviceModel(e.target.value)}
                      className="w-full bg-surface border border-surface-bright rounded px-2.5 py-2 text-xs text-on-surface outline-none"
                    >
                      <option>Pixel 8 Pro</option>
                      <option>Pixel 7</option>
                      <option>Pixel 9 Pro XL</option>
                      <option>Tablet Emulator</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-secondary font-label-md uppercase tracking-wider block">Android Version</label>
                    <select 
                      value={androidVersion}
                      onChange={(e) => setAndroidVersion(e.target.value)}
                      className="w-full bg-surface border border-surface-bright rounded px-2.5 py-2 text-xs text-on-surface outline-none"
                    >
                      <option>Android 14</option>
                      <option>Android 13</option>
                      <option>Android 15 (Beta)</option>
                    </select>
                  </div>

                  <button 
                    onClick={handleStartEmulator}
                    className="w-full bg-primary-container hover:bg-primary-container/90 text-on-primary text-xs font-semibold py-2.5 px-3 rounded flex items-center justify-center gap-2 cursor-pointer transition-all shadow-[0_2px_8px_rgba(103,80,164,0.3)]"
                  >
                    <Play className="size-4" />
                    Start Emulator
                  </button>
                </div>
              ) : (
                // Active controls
                <div className="space-y-3 pt-2">
                  <div className="p-3 bg-surface/30 rounded border border-surface-bright/60 space-y-1.5 text-xs text-secondary">
                    <div className="flex items-center justify-between">
                      <span>Status:</span>
                      <span className={cn(
                        "font-bold uppercase text-[10px] px-1.5 py-0.5 rounded",
                        session.status === "running" && "bg-success/15 text-emerald-400",
                        session.status === "booting" && "bg-primary-container/15 text-primary-container animate-pulse",
                        session.status === "starting" && "bg-secondary/15 text-secondary animate-pulse"
                      )}>
                        {session.status}
                      </span>
                    </div>
                    <div>Device: <span className="text-on-surface font-semibold">{session.emulatorType}</span></div>
                    <div>OS: <span className="text-on-surface font-semibold">{session.androidVersion}</span></div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button 
                      onClick={handleInstallLatestAPK}
                      disabled={session.status !== "running"}
                      className="w-full bg-primary hover:opacity-95 text-white disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold py-2 px-3 rounded flex items-center justify-center gap-2 cursor-pointer transition-all border border-primary-container/20 shadow-sm"
                    >
                      <Download className="size-3.5" />
                      Install latest APK
                    </button>

                    <button 
                      onClick={handleRestartEmulator}
                      className="w-full bg-surface hover:bg-surface-container-high border border-surface-bright text-xs font-medium py-2 px-3 rounded flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <RefreshCw className="size-3.5 text-secondary" />
                      Warm Reboot
                    </button>

                    <button 
                      onClick={handleStopEmulator}
                      className="w-full bg-error/10 hover:bg-error/15 text-error border border-error/20 text-xs font-medium py-2 px-3 rounded flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <Square className="size-3.5" />
                      Power Off
                    </button>
                  </div>
                </div>
              )}

              {/* Sidebar Footer info */}
              <div className="mt-auto p-3 bg-surface/20 border border-surface-bright/60 rounded text-[11px] leading-relaxed text-secondary space-y-1">
                <span className="font-bold text-primary flex items-center gap-1">
                  <AlertCircle className="size-3.5" />
                  DOCKER KVM RUNNER
                </span>
                <p className="opacity-75">
                  The emulator is sandboxed securely within isolated cloud docker nodes. Session states persist in Convex.
                </p>
              </div>
            </div>

            {/* Interactive Screen Simulator (Center) */}
            <div className="flex-1 flex flex-col items-center justify-center p-6 bg-[#000000] relative">
              <div className="absolute inset-0 opacity-5 pointer-events-none bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:16px_16px]" />
              
              {/* Phone Bezel */}
              <div className={cn(
                "rounded-[44px] border-[10px] border-[#2b2b2e] bg-[#121214] flex flex-col relative overflow-hidden shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] transition-all duration-300",
                isLandscape ? "w-full max-w-[720px] aspect-[2/1] max-h-full" : "h-full max-h-[720px] w-auto aspect-[1/2] max-w-full"
              )}>
                {/* Glossy Overlay */}
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/10 pointer-events-none z-40" />

                {/* Notch */}
                {!isLandscape && (
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 w-24 h-4.5 rounded-full bg-black z-50 flex items-center justify-center border border-white/5">
                    <div className="size-1.5 rounded-full bg-[#222] mr-4" />
                    <div className="w-6 h-0.75 rounded-full bg-[#111]" />
                  </div>
                )}

                {/* Status Bar */}
                <div className={cn(
                  "h-7 px-6 pt-1 flex items-center justify-between text-[9px] font-semibold select-none z-35",
                  themeMode === "dark" ? "bg-[#121214] text-white" : "bg-white text-black border-b border-surface-bright/20"
                )}>
                  <span>12:00</span>
                  <div className="flex items-center gap-1.5">
                    <Wifi className="size-3 text-primary-container" />
                    <span className="text-[8px] font-bold">5G</span>
                    <div className="flex items-center gap-0.5">
                      <Battery className="size-3 text-emerald-400" />
                      <Zap className="size-2 text-emerald-400 animate-pulse" />
                    </div>
                  </div>
                </div>

                {/* Screen Body */}
                <div className={cn(
                  "flex-1 flex flex-col overflow-y-auto select-text",
                  themeMode === "dark" ? "bg-[#121214] text-[#E3E2E6]" : "bg-[#FEF7FF] text-[#1C1B1F]"
                )}>
                  {!session || session.status === "stopped" || session.status === "failed" ? (
                    // Stopped UI
                    <div className="size-full flex flex-col items-center justify-center text-center p-4 space-y-3">
                      <Smartphone className="size-10 text-secondary opacity-35" />
                      <p className="text-xs text-secondary leading-normal">
                        Emulator is powered off
                      </p>
                    </div>
                  ) : session.status === "starting" ? (
                    // Starting UI
                    <div className="size-full flex flex-col items-center justify-center text-center p-4 space-y-4">
                      <Loader className="size-8 animate-spin text-primary-container" />
                      <p className="text-xs text-secondary/90 font-medium">
                        Initializing Cloud Container nodes...
                      </p>
                    </div>
                  ) : session.status === "booting" ? (
                    // Booting UI
                    <div className="size-full flex flex-col items-center justify-center text-center p-4 space-y-4 bg-black">
                      <div className="text-white text-lg font-bold tracking-widest animate-pulse">
                        G O O G L E
                      </div>
                      <div className="w-32 h-1 bg-white/10 rounded overflow-hidden">
                        <div className="w-16 h-full bg-primary-container animate-infinite-slide" />
                      </div>
                    </div>
                  ) : (
                    // Running interactive system
                    renderInteractiveAppScreen()
                  )}
                </div>

                {/* Soft Nav Buttons */}
                <div className={cn(
                  "h-9 flex items-center justify-center gap-16 border-t z-35",
                  themeMode === "dark" ? "bg-[#121214] border-surface-bright/10 text-white/30" : "bg-[#FEF7FF] border-surface-bright/20 text-black/20"
                )}>
                  <button 
                    onClick={() => {
                      if (activeAppPackage) {
                        setActiveAppPackage(null);
                      }
                    }}
                    className="hover:text-primary transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button 
                    onClick={() => {
                      setActiveAppPackage(null);
                    }}
                    className="hover:text-primary transition-colors cursor-pointer"
                  >
                    <Circle className="size-3.5" />
                  </button>
                  <button className="hover:text-primary transition-colors cursor-pointer">
                    <NavSquare className="size-3" />
                  </button>
                </div>
              </div>

              {/* Quick buttons under simulator */}
              {session && session.status === "running" && (
                <div className="flex gap-2 mt-4">
                  <button 
                    onClick={handleToggleLandscape}
                    className="px-3 py-1 bg-surface border border-surface-bright rounded text-[10px] text-secondary flex items-center gap-1 cursor-pointer hover:text-primary"
                  >
                    <RotateCw className="size-3" />
                    Rotate View
                  </button>
                  <button 
                    onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
                    className="px-3 py-1 bg-surface border border-surface-bright rounded text-[10px] text-secondary flex items-center gap-1 cursor-pointer hover:text-primary"
                  >
                    <RefreshCw className="size-3" />
                    Toggle Device Theme
                  </button>
                </div>
              )}
            </div>
          </div>
        </Allotment.Pane>

        {/* Lower Area: Logcat Console */}
        <Allotment.Pane minSize={100} maxSize={600} preferredSize={180}>
          <div className="h-full flex flex-col min-h-0 bg-[#000000] border-t border-surface-bright">
            
            {/* Logcat header controls */}
            <div className="h-9 flex items-center justify-between px-4 bg-surface border-b border-surface-bright text-xs shrink-0 select-none">
              <div className="flex items-center gap-2 font-bold text-secondary uppercase tracking-wider">
                <Terminal className="size-4 text-primary" />
                Logcat console
              </div>

              {session && session.status === "running" && (
                <div className="flex items-center gap-3">
                  {/* Search */}
                  <div className="relative flex items-center">
                    <Search className="size-3.5 absolute left-2 text-secondary opacity-60" />
                    <input 
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search logs or tags..."
                      className="bg-[#0A0A0B] border border-surface-bright rounded pl-7 pr-2.5 py-1 text-[11px] outline-none placeholder:text-secondary/40 focus:border-primary-container"
                    />
                  </div>

                  {/* Level selection */}
                  <div className="flex items-center gap-1 text-[11px] text-secondary">
                    <Filter className="size-3 text-primary-container" />
                    <span>Level:</span>
                    <select 
                      value={minLogLevel}
                      onChange={(e) => setMinLogLevel(e.target.value)}
                      className="bg-[#0A0A0B] border border-surface-bright rounded px-2.5 py-0.5 outline-none text-on-surface"
                    >
                      <option value="verbose">Verbose</option>
                      <option value="debug">Debug</option>
                      <option value="info">Info</option>
                      <option value="warning">Warning</option>
                      <option value="error">Error</option>
                    </select>
                  </div>

                  {/* Actions */}
                  <button 
                    onClick={handleClearLogs}
                    className="hover:text-error text-secondary transition-colors cursor-pointer flex items-center gap-1 py-1 text-[10px] uppercase font-bold"
                    title="Clear Logcat Logs"
                  >
                    <Trash2 className="size-3.5" />
                    Clear
                  </button>
                </div>
              )}
            </div>

            {/* Log list */}
            <div className="flex-1 p-3.5 font-code-sm text-[11px] leading-normal overflow-y-auto space-y-0.5 select-text selection:bg-primary-container/20 text-[#A9B1D6]">
              {!session || session.status === "stopped" || session.status === "failed" ? (
                <div className="size-full flex flex-col items-center justify-center text-secondary opacity-35 italic">
                  Emulator offline. Start virtual device to capture Logcat output streams.
                </div>
              ) : logs === undefined ? (
                <div className="flex items-center justify-center p-8">
                  <Loader className="size-4 animate-spin text-secondary opacity-40" />
                </div>
              ) : logs.length === 0 ? (
                <div className="text-secondary opacity-45 italic pl-2">Logs console streaming idle. Waiting for device broadcasts...</div>
              ) : (
                logs.map((log, idx) => {
                  let colorClass = "text-secondary/70";
                  let badgeClass = "text-secondary bg-[#1e1e24] border border-surface-bright/50";
                  
                  if (log.level === "error") {
                    colorClass = "text-red-400 font-semibold";
                    badgeClass = "bg-red-500/10 text-red-400 border border-red-500/30 font-bold";
                  } else if (log.level === "warning") {
                    colorClass = "text-yellow-400";
                    badgeClass = "bg-yellow-500/10 text-yellow-400 border border-yellow-500/30";
                  } else if (log.level === "info") {
                    colorClass = "text-white opacity-90";
                    badgeClass = "bg-blue-500/15 text-blue-400 border border-blue-500/30";
                  } else if (log.level === "debug") {
                    colorClass = "text-sky-300";
                    badgeClass = "bg-sky-500/15 text-sky-400 border border-sky-500/30";
                  }

                  return (
                    <div key={log._id} className={cn("flex items-start gap-3 py-0.5 hover:bg-white/5 rounded pl-1.5 transition-colors", colorClass)}>
                      {/* Timestamp */}
                      <span className="text-[9px] text-secondary/40 select-none font-mono tracking-wider shrink-0 mt-0.5">
                        {new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </span>

                      {/* Tag badge */}
                      <span className={cn("text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider font-bold shrink-0 font-mono", badgeClass)}>
                        {log.tag}
                      </span>

                      {/* Message */}
                      <span className="whitespace-pre-wrap break-all leading-normal flex-1">
                        {log.message}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={logsEndRef} />
            </div>
          </div>
        </Allotment.Pane>
      </Allotment>
    </div>
  );
};

// Helper SVG Icon component
function CheckCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}
