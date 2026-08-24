import { useAuth, useClerk } from "@clerk/nextjs"
import { toast } from "sonner"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ChevronRightIcon, CopyMinusIcon, FilePlusCornerIcon , FolderPlusIcon} from "lucide-react"
import { cn } from "@/lib/utils"
import { useState } from "react"
import { Id } from "../../../../../convex/_generated/dataModel"
import { useProject } from "../../hooks/use-projects"
import { Button } from "@/components/ui/button"
import { useCreateFile, useCreateFolder, useFolderContents } from "../../hooks/use-files"
import { CreateInput } from "./create-input"
import { LoadingRow } from "./loading-row"
import { Tree } from "./tree"

export const FileExplorer = ({
    projectId
}: {
    projectId: Id<"projects">
}) => {
    const { isSignedIn } = useAuth();
    const { openSignIn } = useClerk();
    const [isOpen , setIsOpen] = useState(true);
    const [collapseKey, setCollapseKey] = useState(0);
    const [creating, setCreating] = useState<"file" | "folder" | null>(null);

    const rootFiles = useFolderContents({
        projectId,
        enabled: isOpen,
    });
    const project = useProject(projectId);
    
    const createFile = useCreateFile();
    const createFolder = useCreateFolder();

    const handleCreate = (name: string) => {
        if (!isSignedIn) {
            toast.info("Please sign in to create files or folders", {
                action: {
                    label: "Sign In",
                    onClick: () => openSignIn(),
                }
            });
            setCreating(null);
            return;
        }

        setCreating(null);
        if (creating == "file") {
            createFile({
                projectId,
                name,
                content: "",
                parentId: undefined,
            })
        } else {
            createFolder({
                projectId,
                name,
                parentId: undefined,
            })
        }
    }

    return (
        <div className="batcave-theme h-full bg-surface-container-lowest text-on-surface select-none border-r border-surface-bright flex flex-col w-full font-body-md">
            <ScrollArea className="flex-1">
                <div 
                    role="button"
                    onClick={() => setIsOpen((value) => !value)}
                    className="group/project cursor-pointer w-full text-left flex items-center gap-0.5 h-8.75 bg-surface border-b border-surface-bright px-3 font-bold animate-fade-in"
                >
                    <ChevronRightIcon
                        className={cn(
                            "size-4 shrink-0 text-secondary transition-transform", 
                            isOpen && "rotate-90"
                        )}
                    />
                    <p className="text-xs uppercase font-label-md text-label-md tracking-wider text-primary">
                        {project?.name ?? "Loading..."}
                    </p>
                    <div className="opacity-0 group-hover/project:opacity-100 transition-opacity duration-150 flex items-center gap-1.5 ml-auto">
                        <Button
                            // File
                            onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                if (!isSignedIn) {
                                    toast.info("Please sign in to create files", {
                                        action: {
                                            label: "Sign In",
                                            onClick: () => openSignIn(),
                                        }
                                    });
                                    return;
                                }
                                setIsOpen(true);
                                setCreating("file");
                            }}
                            variant="highlight"
                            size="icon-xs"
                            className="border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high transition-all rounded-sm flex items-center justify-center p-0 size-5 cursor-pointer"
                        >
                            <FilePlusCornerIcon className="size-3.5"/>
                        </Button>

                        <Button
                            // Folder
                            onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                if (!isSignedIn) {
                                    toast.info("Please sign in to create folders", {
                                        action: {
                                            label: "Sign In",
                                            onClick: () => openSignIn(),
                                        }
                                    });
                                    return;
                                }
                                setIsOpen(true);
                                setCreating("folder");
                            }}
                            variant="highlight"
                            size="icon-xs"
                            className="border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high transition-all rounded-sm flex items-center justify-center p-0 size-5 cursor-pointer"
                        >
                            <FolderPlusIcon className="size-3.5"/>
                        </Button>

                        <Button
                            // Reset / Collapse
                            onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setCollapseKey((prev) => prev + 1);
                            }}
                            variant="highlight"
                            size="icon-xs"
                            className="border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high transition-all rounded-sm flex items-center justify-center p-0 size-5 cursor-pointer"
                        >
                            <CopyMinusIcon className="size-3"/>
                        </Button>
                    </div>
                </div>

                <div className="p-2">
                    {isOpen && (
                        <>
                            {rootFiles === undefined && <LoadingRow level={0}/>}
                            {creating && (
                                <CreateInput
                                    type={creating}
                                    level={0}
                                    onSubmit={handleCreate}
                                    onCancel={() => setCreating(null)}
                                />
                            )}
                            {rootFiles?.map((item) => (
                                <Tree
                                    key={`${item._id}-${collapseKey}`}
                                    item={item}
                                    level={0}
                                    projectId={projectId}
                                />
                            ))}
                        </>
                    )}
                </div>
            </ScrollArea>
        </div>
    )
}
