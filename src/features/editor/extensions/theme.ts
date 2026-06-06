import { EditorView } from "@codemirror/view";

export const customTheme = EditorView.theme({
  "&": {
    outline: "none !important",
    height: "100%",
    backgroundColor: "#0A0A0B !important",
    color: "var(--on-surface) !important",
  },
  ".cm-gutters": {
    backgroundColor: "#0A0A0B !important",
    color: "var(--outline) !important",
    borderRight: "1px solid var(--surface-bright) !important",
  },
  ".cm-activeLine": {
    backgroundColor: "rgba(255, 215, 0, 0.04) !important",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "rgba(255, 215, 0, 0.08) !important",
    color: "var(--primary) !important",
  },
  ".cm-content": {
    fontFamily: "var(--font-code-sm), var(--font-plex-mono), monospace",
    fontSize: "14px",
  },
  ".cm-scroller": {
    scrollbarWidth: "thin",
    scrollbarColor: "#3a393a transparent",
  },
})