"use client";

import { useState, useEffect } from "react";
import { useFile, useFiles } from "@/features/projects/hooks/use-files";
import { useEditor } from "@/features/editor/hooks/use-editor";
import { Id } from "../../../../convex/_generated/dataModel";
import { cn } from "@/lib/utils";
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
  Zap,
  Image as ImageIcon,
  RotateCw,
  Plus,
  ArrowLeft,
  MoreVertical,
  Search,
  User,
  Home,
  Settings
} from "lucide-react";

interface AndroidPreviewProps {
  projectId: Id<"projects">;
  hideSidebar?: boolean;
}

const parseDimension = (val?: string): string | undefined => {
  if (!val) return undefined;
  const clean = val.replace(/(dp|sp|px)/g, "").trim();
  const num = parseFloat(clean);
  if (isNaN(num)) return undefined;
  return `${num}px`;
};

const resolveResourceString = (val?: string, files?: any[]): string => {
  if (!val) return "";
  if (val.startsWith("@string/")) {
    const key = val.replace("@string/", "");
    const stringsFile = files?.find(f => f.name.toLowerCase() === "strings.xml");
    if (stringsFile && stringsFile.content) {
      const match = stringsFile.content.match(new RegExp(`<string name="${key}">([\\s\\S]*?)</string>`));
      if (match) return match[1];
    }
    return key.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }
  return val;
};

const resolveResourceColor = (val?: string, files?: any[]): string | undefined => {
  if (!val) return undefined;
  if (val.startsWith("#")) return val;
  if (val.startsWith("@color/") || val.startsWith("@android:color/")) {
    const key = val.replace(/@android:color\/|@color\//, "");
    if (key === "white") return "#FFFFFF";
    if (key === "black") return "#000000";
    if (key === "transparent") return "transparent";
    const colorsFile = files?.find(f => f.name.toLowerCase() === "colors.xml");
    if (colorsFile && colorsFile.content) {
      const match = colorsFile.content.match(new RegExp(`<color name="${key}">([\\s\\S]*?)</color>`));
      if (match) return match[1];
    }
    if (key.includes("primary") || key.includes("purple")) return "#6750A4";
    if (key.includes("secondary")) return "#625B71";
  }
  return undefined;
};

const getWidgetStyle = (attrs: Record<string, string>, files?: any[]): React.CSSProperties => {
  const style: React.CSSProperties = {};

  // Text size
  if (attrs["android:textSize"]) {
    const size = parseDimension(attrs["android:textSize"]);
    if (size) style.fontSize = size;
  }

  // Text color
  if (attrs["android:textColor"]) {
    const col = resolveResourceColor(attrs["android:textColor"], files);
    if (col) style.color = col;
  }

  // Background color / tint
  if (attrs["android:background"] || attrs["android:backgroundTint"]) {
    const bgVal = attrs["android:background"] || attrs["android:backgroundTint"];
    const bg = resolveResourceColor(bgVal, files);
    if (bg) style.backgroundColor = bg;
  }

  // Margins
  if (attrs["android:layout_margin"]) {
    const m = parseDimension(attrs["android:layout_margin"]);
    if (m) style.margin = m;
  }
  if (attrs["android:layout_marginTop"]) {
    const m = parseDimension(attrs["android:layout_marginTop"]);
    if (m) style.marginTop = m;
  }
  if (attrs["android:layout_marginBottom"]) {
    const m = parseDimension(attrs["android:layout_marginBottom"]);
    if (m) style.marginBottom = m;
  }
  if (attrs["android:layout_marginStart"] || attrs["android:layout_marginLeft"]) {
    const m = parseDimension(attrs["android:layout_marginStart"] || attrs["android:layout_marginLeft"]);
    if (m) style.marginLeft = m;
  }
  if (attrs["android:layout_marginEnd"] || attrs["android:layout_marginRight"]) {
    const m = parseDimension(attrs["android:layout_marginEnd"] || attrs["android:layout_marginRight"]);
    if (m) style.marginRight = m;
  }

  // Padding
  if (attrs["android:padding"]) {
    const p = parseDimension(attrs["android:padding"]);
    if (p) style.padding = p;
  }
  if (attrs["android:paddingTop"]) {
    const p = parseDimension(attrs["android:paddingTop"]);
    if (p) style.paddingTop = p;
  }
  if (attrs["android:paddingBottom"]) {
    const p = parseDimension(attrs["android:paddingBottom"]);
    if (p) style.paddingBottom = p;
  }
  if (attrs["android:paddingStart"] || attrs["android:paddingLeft"]) {
    const p = parseDimension(attrs["android:paddingStart"] || attrs["android:paddingLeft"]);
    if (p) style.paddingLeft = p;
  }
  if (attrs["android:paddingEnd"] || attrs["android:paddingRight"]) {
    const p = parseDimension(attrs["android:paddingEnd"] || attrs["android:paddingRight"]);
    if (p) style.paddingRight = p;
  }

  return style;
};

const getGravityClasses = (gravity?: string) => {
  if (!gravity) return "";
  const parts = gravity.split("|").map(s => s.trim().toLowerCase());
  const classes: string[] = [];
  
  if (parts.includes("center")) {
    classes.push("justify-center", "items-center", "text-center");
  } else {
    if (parts.includes("center_horizontal")) {
      classes.push("items-center", "text-center");
    }
    if (parts.includes("center_vertical")) {
      classes.push("justify-center");
    }
    if (parts.includes("right") || parts.includes("end")) {
      classes.push("items-end", "text-right");
    }
    if (parts.includes("bottom")) {
      classes.push("justify-end");
    }
  }
  return classes.join(" ");
};

export const AndroidPreview = ({ projectId, hideSidebar = false }: AndroidPreviewProps) => {
  const { activeTabId } = useEditor(projectId);
  const activeFile = useFile(activeTabId);
  const projectFiles = useFiles(projectId);

  const [darkMode, setDarkMode] = useState(true);
  const [deviceModel, setDeviceModel] = useState("Pixel 8 Pro");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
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

  // Robust recursive XML DOM Parser
  const parseXmlLayout = (xmlContent: string) => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlContent, "text/xml");
      
      const parserErrorNode = doc.querySelector("parsererror");
      if (parserErrorNode) {
        setParserError("XML syntax error: " + parserErrorNode.textContent);
        setParsedElements([]);
        return;
      }

      const rootElement = doc.documentElement;
      if (!rootElement) {
        setParserError("Empty layout document");
        setParsedElements([]);
        return;
      }

      const parseNode = (node: Element): any => {
        const attrs: { [key: string]: string } = {};
        for (let i = 0; i < node.attributes.length; i++) {
          const attr = node.attributes[i];
          attrs[attr.name] = attr.value;
        }

        const children: any[] = [];
        for (let i = 0; i < node.children.length; i++) {
          const child = node.children[i];
          if (child.nodeType === 1) {
            children.push(parseNode(child as Element));
          }
        }

        return {
          type: node.tagName,
          attrs,
          children
        };
      };

      const parsedRoot = parseNode(rootElement);
      setParserError(null);
      setParsedElements([parsedRoot]);
    } catch (err) {
      setParserError("XML Parsing error: " + (err instanceof Error ? err.message : "Unknown error"));
      setParsedElements([]);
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

    const widgetStyle = getWidgetStyle(attrs, projectFiles);
    const gravityClasses = getGravityClasses(attrs["android:gravity"]);
    const isMatchParentHeight = attrs["android:layout_height"] === "match_parent" || attrs["android:layout_height"] === "fill_parent";
    const isMatchParentWidth = attrs["android:layout_width"] === "match_parent" || attrs["android:layout_width"] === "fill_parent" || !attrs["android:layout_width"];

    switch (cleanType) {
      case "LinearLayout": {
        const orientation = attrs["android:orientation"] === "horizontal" ? "flex-row" : "flex-col";
        return (
          <div 
            key={index} 
            style={widgetStyle}
            className={cn(
              "flex animate-fade-in transition-all self-stretch",
              orientation,
              isMatchParentWidth ? "w-full" : "w-auto",
              isMatchParentHeight ? "h-full flex-1 min-h-full" : "h-auto",
              gravityClasses
            )}
          >
            {children.map((child: any, cidx: number) => renderXmlWidget(child, cidx))}
          </div>
        );
      }

      case "ConstraintLayout":
      case "RelativeLayout":
      case "FrameLayout":
        return (
          <div 
            key={index} 
            style={widgetStyle}
            className={cn(
              "relative flex flex-col animate-fade-in transition-all self-stretch",
              isMatchParentWidth ? "w-full" : "w-auto",
              isMatchParentHeight ? "h-full flex-1 min-h-full" : "h-auto",
              gravityClasses
            )}
          >
            {children.length > 0 
              ? children.map((child: any, cidx: number) => renderXmlWidget(child, cidx))
              : <p className="text-[10px] text-secondary text-center opacity-40 italic py-2">Empty ViewGroup ({cleanType})</p>
            }
          </div>
        );

      case "ScrollView":
      case "NestedScrollView":
        return (
          <div 
            key={index} 
            style={widgetStyle}
            className="w-full h-full overflow-y-auto flex flex-col self-stretch"
          >
            {children.map((child: any, cidx: number) => renderXmlWidget(child, cidx))}
          </div>
        );

      case "Toolbar":
      case "AppBarLayout":
      case "MaterialToolbar": {
        const title = resolveResourceString(attrs["android:title"] || attrs["app:title"], projectFiles) || "App Screen";
        return (
          <div key={index} style={widgetStyle} className={cn("w-full h-14 px-4 flex items-center justify-between shrink-0 shadow-sm border-b", darkMode ? "bg-[#1E1B2E] border-white/10 text-white" : "bg-[#6750A4] text-white border-transparent")}>
            <div className="flex items-center gap-3">
              <ArrowLeft className="size-5 cursor-pointer opacity-80 hover:opacity-100" />
              <h5 className="font-semibold text-base tracking-wide">{title}</h5>
            </div>
            <MoreVertical className="size-5 cursor-pointer opacity-80 hover:opacity-100" />
          </div>
        );
      }

      case "TextView": {
        const rawText = attrs["android:text"] || "TextView";
        const text = resolveResourceString(rawText, projectFiles);
        const isBold = attrs["android:textStyle"]?.includes("bold");
        const isItalic = attrs["android:textStyle"]?.includes("italic");
        return (
          <span 
            key={index} 
            style={widgetStyle}
            className={cn(
              "block leading-tight font-sans transition-all",
              isBold && "font-bold",
              isItalic && "italic",
              gravityClasses,
              darkMode ? "text-white" : "text-gray-900"
            )}
          >
            {text}
          </span>
        );
      }

      case "Button":
      case "MaterialButton": {
        const rawText = attrs["android:text"] || "Button";
        const text = resolveResourceString(rawText, projectFiles);
        const customBg = widgetStyle.backgroundColor;
        return (
          <div key={index} style={widgetStyle} className="w-full">
            <button 
              className={cn(
                "w-full py-3.5 px-6 rounded-full text-xs font-semibold tracking-wide transition-all shadow-md active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2",
                !customBg && (darkMode ? "bg-[#D0BCFF] text-[#381E72] hover:bg-[#E8DEF8]" : "bg-[#6750A4] text-white hover:bg-[#523E87]")
              )}
            >
              {text}
            </button>
          </div>
        );
      }

      case "EditText":
      case "TextInputEditText": {
        const rawHint = attrs["android:hint"] || "Enter text...";
        const hint = resolveResourceString(rawHint, projectFiles);
        const inputType = attrs["android:inputType"] === "textPassword" ? "password" : "text";
        const rawText = attrs["android:text"] || "";
        const text = resolveResourceString(rawText, projectFiles);
        return (
          <div key={index} style={widgetStyle} className="w-full relative group">
            <input 
              readOnly 
              type={inputType}
              defaultValue={text} 
              placeholder={hint} 
              className={cn(
                "w-full border px-4 py-3.5 text-xs rounded-xl outline-none transition-all shadow-sm",
                darkMode 
                  ? "border-white/20 bg-white/5 text-white placeholder:text-white/40 focus:border-[#D0BCFF]" 
                  : "border-gray-300 bg-gray-50 text-gray-900 placeholder:text-gray-400 focus:border-[#6750A4]"
              )} 
            />
          </div>
        );
      }

      case "FloatingActionButton":
        return (
          <div key={index} style={widgetStyle} className="absolute bottom-6 right-6 z-30">
            <button className="size-14 rounded-2xl bg-[#D0BCFF] text-[#381E72] shadow-lg flex items-center justify-center hover:scale-105 transition-all">
              <Plus className="size-6" />
            </button>
          </div>
        );

      case "ImageView":
      case "ImageButton": {
        const src = attrs["android:src"] || attrs["app:srcCompat"];
        return (
          <div key={index} style={widgetStyle} className="flex items-center justify-center p-2">
            {src && !src.startsWith("@") ? (
              <img src={src} alt="Android View" className="max-w-full max-h-48 object-contain rounded" />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-primary-container/20 border border-primary-container/40 flex items-center justify-center text-primary">
                <ImageIcon className="size-8 opacity-60" />
              </div>
            )}
          </div>
        );
      }

      case "CardView":
      case "MaterialCardView":
        return (
          <div 
            key={index} 
            style={widgetStyle}
            className={cn(
              "w-full rounded-2xl p-4 border shadow-sm transition-all flex flex-col gap-3",
              darkMode ? "bg-[#1E1B2E] border-white/10 text-white" : "bg-white border-gray-200 text-gray-900"
            )}
          >
            {children.map((child: any, cidx: number) => renderXmlWidget(child, cidx))}
          </div>
        );

      case "RecyclerView":
        return (
          <div key={index} style={widgetStyle} className="w-full flex flex-col gap-2.5 p-1 border border-surface-bright border-dashed rounded-lg">
            <span className="text-[9px] text-secondary opacity-50 uppercase tracking-widest pl-1 font-bold">RecyclerView</span>
            {[1, 2, 3].map((item) => (
              <div key={item} className="p-3 bg-surface/30 border border-surface-bright/60 rounded-xl flex items-center gap-3">
                <div className="size-9 rounded-full bg-primary-container/20 flex items-center justify-center text-xs text-primary font-bold">
                  {item}
                </div>
                <div>
                  <h6 className="text-xs font-bold text-on-surface">RecyclerView List Item {item}</h6>
                  <p className="text-[9px] text-secondary opacity-60">Subtext information detail line {item}</p>
                </div>
              </div>
            ))}
          </div>
        );

      case "BottomNavigationView":
      case "NavigationBarView":
        return (
          <div key={index} style={widgetStyle} className={cn("w-full h-16 flex items-center justify-around border-t shrink-0 mt-auto", darkMode ? "bg-[#1E1B2E] border-white/10 text-white/70" : "bg-white border-gray-200 text-gray-600")}>
            <div className="flex flex-col items-center gap-1 text-[#D0BCFF]">
              <Home className="size-5" />
              <span className="text-[9px] font-medium">Home</span>
            </div>
            <div className="flex flex-col items-center gap-1 opacity-70">
              <Search className="size-5" />
              <span className="text-[9px] font-medium">Explore</span>
            </div>
            <div className="flex flex-col items-center gap-1 opacity-70">
              <User className="size-5" />
              <span className="text-[9px] font-medium">Profile</span>
            </div>
          </div>
        );

      default:
        return (
          <div key={index} style={widgetStyle} className="p-2 border border-surface-bright bg-surface-container rounded text-xs text-secondary italic">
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

  const getDeviceDimensions = () => {
    if (orientation === "landscape") {
      switch (deviceModel) {
        case "Galaxy S24 Ultra":
          return "w-[680px] h-[380px]";
        case "Nexus 5X (Legacy)":
          return "w-[560px] h-[310px]";
        case "Pixel 8 Pro":
        default:
          return "w-[640px] h-[350px]";
      }
    }

    switch (deviceModel) {
      case "Galaxy S24 Ultra":
        return "w-[380px] h-[680px]";
      case "Nexus 5X (Legacy)":
        return "w-[310px] h-[560px]";
      case "Pixel 8 Pro":
      default:
        return "w-[350px] h-[640px]";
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
              className="w-full bg-surface border border-surface-bright rounded px-2.5 py-2 text-xs text-on-surface outline-none cursor-pointer"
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

          <div className="space-y-2 pt-1">
            <label className="text-[10px] text-secondary font-label-md uppercase tracking-wider block">Orientation</label>
            <button 
              onClick={() => setOrientation(o => o === "portrait" ? "landscape" : "portrait")}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-sm border border-surface-bright text-xs text-secondary hover:text-primary hover:border-primary-container transition-all cursor-pointer"
            >
              <RotateCw className="size-3.5" />
              Toggle {orientation === "portrait" ? "Landscape" : "Portrait"}
            </button>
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
          <div className={cn(
            getDeviceDimensions(),
            "rounded-[48px] border-[12px] border-[#1C1C1E] bg-[#121214] flex flex-col relative overflow-hidden shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)] transition-all"
          )}>
            
            {/* Glossy Overlay Reflection Effect */}
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/10 pointer-events-none z-40" />

            {/* Notch / Dynamic Island */}
            {orientation === "portrait" && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 w-28 h-5 rounded-full bg-black z-50 flex items-center justify-center border border-white/5">
                <div className="size-1.5 rounded-full bg-[#222] mr-6 animate-pulse" />
                <div className="w-8 h-1 rounded-full bg-[#111]" />
              </div>
            )}

            {/* Android Status Bar */}
            <div className={`h-8 px-6 pt-1 flex items-center justify-between text-[10px] font-semibold select-none z-35 shrink-0 ${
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
            <div className={`flex-1 flex flex-col relative overflow-y-auto ${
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
                <div className="w-full h-full flex flex-col">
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
            <div className={`h-10 flex items-center justify-center gap-16 border-t z-35 shrink-0 ${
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
