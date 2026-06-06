import { cn } from "@/lib/utils";
import {
    ContextMenu,
    ContextMenuItem,
    ContextMenuContent,
    ContextMenuTrigger,
    ContextMenuShortcut,
    ContextMenuSeparator
} from "@/components/ui/context-menu"

import { getItemPadding } from "./constants";
import { Doc } from "../../../../../convex/_generated/dataModel";

export const TreeItemWrapper = ({
    item,
    children,
    level,
    isActive,
    onClick,
    onDoubleClick,
    onRename,
    onDelete,
    onCreateFile,
    onCreateFolder,
}: {
    item: Doc<"files">;
    children: React.ReactNode;
    level: number;
    isActive?: boolean;
    onClick?: () => void;
    onDoubleClick?: () => void;
    onRename?: () => void;
    onDelete?: () => void;
    onCreateFile?: () => void;
    onCreateFolder?: () => void;
}) => {
    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <button
                    onClick={onClick}
                    onDoubleClick={onDoubleClick}
                    onKeyDown={(e) => {
                        e.preventDefault();
                        onRename?.();
                    }}
                    className={cn(
                        "group flex items-center gap-1.5 w-full h-7 text-xs hover:bg-surface-container-high/65 transition-colors outline-none text-secondary hover:text-on-surface cursor-pointer text-left px-2 rounded-[2px]",
                        isActive && "bg-surface-container-high text-on-surface font-semibold"
                    )}
                    style={{ paddingLeft: getItemPadding(level, item.type === "file") }}
                >
                    {children}
                </button>
            </ContextMenuTrigger>
            <ContextMenuContent
                onCloseAutoFocus={(e) => e.preventDefault()}
                className="w-52 bg-surface-container border border-surface-bright rounded-md text-on-surface shadow-lg p-1 font-body-md"
            >
                {item.type === "folder" && (
                    <>
                        <ContextMenuItem 
                            onClick={onCreateFile}
                            className="text-xs cursor-pointer focus:bg-surface-container-high focus:text-primary px-2.5 py-1.5 outline-none rounded-sm flex items-center justify-between transition-colors"
                        >
                            New File...
                        </ContextMenuItem>
                        <ContextMenuItem 
                            onClick={onCreateFolder}
                            className="text-xs cursor-pointer focus:bg-surface-container-high focus:text-primary px-2.5 py-1.5 outline-none rounded-sm flex items-center justify-between transition-colors"
                        >
                            New Folder...
                        </ContextMenuItem>
                        <ContextMenuSeparator className="bg-surface-bright/50 my-1" />
                    </>
                )}
                <ContextMenuItem 
                    onClick={onRename}
                    className="text-xs cursor-pointer focus:bg-surface-container-high focus:text-primary px-2.5 py-1.5 outline-none rounded-sm flex items-center justify-between transition-colors"
                >
                    <span>Rename...</span>
                    <ContextMenuShortcut className="text-secondary font-code-sm text-[10px] opacity-60">
                        Enter
                    </ContextMenuShortcut>
                </ContextMenuItem>
                <ContextMenuItem 
                    onClick={onDelete}
                    className="text-xs cursor-pointer focus:bg-destructive/15 focus:text-red-400 px-2.5 py-1.5 outline-none rounded-sm flex items-center justify-between text-red-400/90 transition-colors"
                >
                    <span>Delete Permanently</span>
                    <ContextMenuShortcut className="text-secondary font-code-sm text-[10px] opacity-60">
                        Backspace
                    </ContextMenuShortcut>
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}