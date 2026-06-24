"use client";

import { useState, useEffect } from "react";
import { useFile, useFiles } from "@/features/projects/hooks/use-files";
import { useEditor } from "@/features/editor/hooks/use-editor";
import { Id } from "../../../../convex/_generated/dataModel";
import { 
  Wifi, 
  Battery, 
  Info,
  ChevronLeft,
  Square,
  Circle,
  Smartphone,
  Sun,
  Moon,
  Zap
} from "lucide-react";

interface AndroidPreviewProps {
  projectId: Id<"projects">;
  hideSidebar?: boolean;
}

export const AndroidPreview = ({ projectId, hideSidebar = false }: AndroidPreviewProps) => {
  const { activeTabId } = useEditor(projectId);
  const activeFile = useFile(activeTabId);
  const projectFiles = useFiles(projectId);

  const [darkMode, setDarkMode] = useState(true);
  const [deviceModel, setDeviceModel] = useState("Pixel 8 Pro");
  const [parsedElements, setParsedElements] = useState<any[]>([]);
  const [parserError, setParserError] = useState<string | null>(null);
  const [previewingSource, setPreviewingSource] = useState<string>("");

  useEffect(() => {
    if (!activeFile || !activeFile.content) {
      setParsedElements([]);
      setParserError(null);
      setPreviewingSource("");
      return;
    }

    try {
      const name = activeFile.name.toLowerCase();
      setParserError(null);

      if (name.endsWith(".xml")) {
        setPreviewingSource(activeFile.name);
        parseXmlLayout(activeFile.content);
      } else if (name.endsWith(".kt")) {
        setPreviewingSource(activeFile.name);
        parseComposeScreen(activeFile.content);
      } else if (name.endsWith(".java")) {
        // Java layout link resolution (Staff Engineer Feature)
        const layoutMatch = activeFile.content.match(/setContentView\s*\(\s*R\s*\.\s*layout\s*\.\s*([a-zA-Z0-9_]+)\s*\)/);
        if (layoutMatch) {
          const layoutName = `${layoutMatch[1]}.xml`;
          const layoutFile = projectFiles?.find(f => f.name.toLowerCase() === layoutName.toLowerCase() && f.type === "file");
          
          if (layoutFile && layoutFile.content) {
            setPreviewingSource(`${layoutName} (linked from ${activeFile.name})`);
            parseXmlLayout(layoutFile.content);
          } else {
            setParsedElements([]);
            setParserError(`Referenced layout file "${layoutName}" not found in project resources.`);
            setPreviewingSource("");
          }
        } else {
          setParsedElements([]);
          setParserError(`Java Class ${activeFile.name} opened. To preview layout, ensure it contains setContentView(R.layout.layout_name).`);
          setPreviewingSource("");
        }
      } else {
        setParsedElements([]);
        setParserError("Unsupported Android resource. Open a res/layout/xxx.xml file, Kotlin composable file, or Java activity class.");
        setPreviewingSource("");
      }
    } catch (err) {
      setParserError("Parsing error: " + (err instanceof Error ? err.message : "Unknown error"));
      setPreviewingSource("");
    }
  }, [activeFile, projectFiles]);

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

    if (elements.length === 0) {
      setParserError("No layout tags detected. Ensure layout XML conforms to standard Android res syntax.");
    } else {
      setParserError(null);
      setParsedElements(elements);
    }
  };

  const parseComposeScreen = (ktContent: string) => {
    const elements: any[] = [];
    const lines = ktContent.split("\n");
    let inColumn = false;
    let inRow = false;

    lines.forEach((line) => {
      const trimmed = line.trim();

      if (trimmed.startsWith("Column")) {
        inColumn = true;
        elements.push({ type: "Column", attrs: {}, children: [] });
        return;
      }
      if (trimmed.startsWith("Row")) {
        inRow = true;
        elements.push({ type: "Row", attrs: {}, children: [] });
        return;
      }

      if (trimmed.startsWith("Button")) {
        const textMatch = trimmed.match(/Text\(\"([^\"]+)\"\)/) || ktContent.match(/Button[\s\S]*?Text\(\"([^\"]+)\"\)/);
        const label = textMatch ? textMatch[1] : "Button";
        appendElement({ type: "Button", attrs: { text: label } });
      }
      else if (trimmed.startsWith("OutlinedTextField") || trimmed.startsWith("TextField")) {
        const labelMatch = trimmed.match(/label\s*=\s*\{\s*Text\(\"([^\"]+)\"\)/) || ktContent.match(/OutlinedTextField[\s\S]*?label\s*=\s*\{\s*Text\(\"([^\"]+)\"\)/);
        const label = labelMatch ? labelMatch[1] : "Input Field";
        const valMatch = trimmed.match(/value\s*=\s*\"([^\"]*)\"/) || trimmed.match(/value\s*=\s*([a-zA-Z0-9_]+)/);
        const value = valMatch ? (valMatch[1] || "") : "";
        appendElement({ type: "OutlinedTextField", attrs: { label, value } });
      }
      else if (trimmed.startsWith("Text(")) {
        const textValMatch = trimmed.match(/Text\(\"([^\"]+)\"\)/);
        if (textValMatch) {
          const fontSizeMatch = trimmed.match(/fontSize\s*=\s*([0-9]+)\.sp/);
          const size = fontSizeMatch ? fontSizeMatch[1] : "16";
          const colorMatch = trimmed.match(/color\s*=\s*Color\.([A-Z]+)/) || trimmed.match(/color\s*=\s*MaterialTheme\.colorScheme\.([a-zA-Z0-9_]+)/);
          const colorType = colorMatch ? colorMatch[1] : "primary";

          appendElement({ type: "Text", attrs: { text: textValMatch[1], fontSize: size, color: colorType } });
        }
      }
      else if (trimmed.startsWith("Spacer")) {
        const heightMatch = trimmed.match(/height\(([0-9]+)\.dp\)/);
        const height = heightMatch ? heightMatch[1] : "8";
        appendElement({ type: "Spacer", attrs: { height } });
      }
      else if (trimmed.startsWith("Card") || trimmed.startsWith("ElevatedCard")) {
        appendElement({ type: "Card", attrs: {}, children: [] });
      }
    });

    function appendElement(el: any) {
      if (elements.length > 0 && (inColumn || inRow)) {
        elements[elements.length - 1].children = elements[elements.length - 1].children || [];
        elements[elements.length - 1].children.push(el);
      } else {
        elements.push(el);
      }
    }

    if (elements.length === 0) {
      setParserError("No Compose elements detected in active file.");
    } else {
      setParserError(null);
      setParsedElements(elements);
    }
  };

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
          <div key={index} className="w-full bg-[#1b1b1f] border border-surface-bright/70 p-4 rounded-xl shadow-md">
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
          <button key={index} className="w-full bg-primary-container text-on-primary py-2.5 px-4 rounded-full text-xs font-semibold shadow hover:opacity-90 transition-opacity">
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

  return (
    <div className="size-full flex flex-col md:flex-row bg-[#0A0A0B] border-t border-surface-bright text-[#e5e2e3] font-body-md select-none">
      
      {/* Settings / Controls Sidebar */}
      {!hideSidebar && (
        <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-surface-bright p-4 flex flex-col gap-4 shrink-0 bg-[#0E0E10]">
          <h4 className="font-bold text-xs uppercase tracking-wider text-primary flex items-center gap-1.5">
            <Smartphone className="size-4 text-primary-container" />
            Device Simulator
          </h4>
          <div className="space-y-1">
            <label className="text-[10px] text-secondary font-label-md uppercase tracking-wider">Simulated Device</label>
            <select 
              value={deviceModel}
              onChange={(e) => setDeviceModel(e.target.value)}
              className="w-full bg-surface border border-surface-bright rounded px-2.5 py-2 text-xs text-on-surface outline-none"
            >
              <option>Pixel 8 Pro</option>
              <option>Galaxy S24 Ultra</option>
              <option>Nexus 5X (Legacy)</option>
            </select>
          </div>

          <div className="space-y-2 pt-2">
            <label className="text-[10px] text-secondary font-label-md uppercase tracking-wider block">Visual Theme</label>
            <div className="flex gap-2">
              <button 
                onClick={() => setDarkMode(false)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-sm border text-xs cursor-pointer transition-all ${
                  !darkMode ? "bg-primary-container/10 border-primary-container text-primary" : "border-surface-bright text-secondary hover:text-primary"
                }`}
              >
                <Sun className="size-3.5" />
                Light
              </button>
              <button 
                onClick={() => setDarkMode(true)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-sm border text-xs cursor-pointer transition-all ${
                  darkMode ? "bg-primary-container/10 border-primary-container text-primary" : "border-surface-bright text-secondary hover:text-primary"
                }`}
              >
                <Moon className="size-3.5" />
                Dark
              </button>
            </div>
          </div>

          <div className="mt-auto p-3.5 bg-surface/20 border border-surface-bright/80 rounded text-[11px] leading-relaxed text-secondary space-y-1.5">
            <span className="font-bold text-primary flex items-center gap-1">
              <Info className="size-3.5" />
              JAVA & COMPOSABLE LINK
            </span>
            <p className="opacity-80">
              Open any layout XML, Kotlin Composable class, or Java Activity class. Java layouts are dynamically linked using their R.layout reference.
            </p>
          </div>
        </div>
      )}

      {/* Main Preview Simulator Frame */}
      <div className="flex-1 flex items-center justify-center p-6 bg-[#000000] overflow-y-auto relative">
        {/* Subtle grid background */}
        <div className="absolute inset-0 opacity-5 pointer-events-none bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:16px_16px]" />

        <div className="flex flex-col items-center gap-4 relative z-10">
          
          {/* Simulated Mobile Device Bezel Frame */}
          <div className="w-80 h-[580px] rounded-[44px] border-[10px] border-[#2b2b2e] bg-[#121214] flex flex-col relative overflow-hidden shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] transition-all">
            
            {/* Glossy Overlay Reflection Effect */}
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/10 pointer-events-none z-40" />

            {/* Notch / Dynamic Island */}
            <div className="absolute top-2 left-1/2 -translate-x-1/2 w-28 h-5 rounded-full bg-black z-50 flex items-center justify-center border border-white/5">
              <div className="size-1.5 rounded-full bg-[#222] mr-6 animate-pulse" />
              <div className="w-8 h-1 rounded-full bg-[#111]" />
            </div>

            {/* Android Status Bar */}
            <div className={`h-8 px-6 pt-1.5 flex items-center justify-between text-[10px] font-semibold select-none z-35 ${
              darkMode ? "bg-[#121214] text-white" : "bg-white text-black border-b border-surface-bright/20"
            }`}>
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

            {/* Phone Screen Viewport */}
            <div className={`flex-1 flex flex-col p-5 overflow-y-auto ${
              darkMode ? "bg-[#121214] text-[#E3E2E6]" : "bg-[#FEF7FF] text-[#1C1B1F]"
            }`}>
              {parserError ? (
                <div className="size-full flex flex-col items-center justify-center text-center p-4 space-y-4">
                  <Smartphone className="size-12 text-secondary opacity-35 animate-pulse" />
                  <p className="text-xs text-secondary/80 font-medium leading-relaxed">
                    {parserError}
                  </p>
                </div>
              ) : parsedElements.length > 0 ? (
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
              ) : (
                <div className="size-full flex flex-col items-center justify-center text-center p-4 space-y-3">
                  <Smartphone className="size-10 text-secondary opacity-25" />
                  <p className="text-xs text-secondary leading-normal">
                    Open an Android file to preview UI
                  </p>
                </div>
              )}
            </div>

            {/* Android Soft Navigation Bar */}
            <div className={`h-10 flex items-center justify-center gap-16 border-t z-35 ${
              darkMode ? "bg-[#121214] border-surface-bright/10 text-white/30" : "bg-[#FEF7FF] border-surface-bright/20 text-black/20"
            }`}>
              <button className="hover:text-primary transition-colors cursor-pointer">
                <ChevronLeft className="size-4" />
              </button>
              <button className="hover:text-primary transition-colors cursor-pointer">
                <Circle className="size-3.5" />
              </button>
              <button className="hover:text-primary transition-colors cursor-pointer">
                <Square className="size-3" />
              </button>
            </div>
            
          </div>
          
          {/* Active File Metadata Badge */}
          {previewingSource && (
            <div className="px-3 py-1 bg-surface-container border border-surface-bright rounded text-[10px] text-secondary font-code-sm shadow-sm animate-fade-in">
              Rendering: {previewingSource}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
