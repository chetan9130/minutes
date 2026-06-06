import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useProjectsPartial, useDeleteProject } from "../hooks/use-projects";
import { Kbd } from "@/components/ui/kbd";
import { Doc, Id } from "../../../../convex/_generated/dataModel";
import Link from "next/dist/client/link";
import { AlertCircleIcon, ArrowRightIcon, GlobeIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { FaGithub } from "react-icons/fa";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuTrigger,
} from "@/components/ui/context-menu";

const formatTimestamp = (timestamp: number) => {
    return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
}

interface ProjectsListProps {
    onViewAll: () => void;
}

interface DeleteConfirmDialogProps {
    open: boolean;
    projectName: string;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
    isSubmitting: boolean;
}

export const DeleteConfirmDialog = ({
    open,
    projectName,
    onOpenChange,
    onConfirm,
    isSubmitting,
}: DeleteConfirmDialogProps) => {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="batcave-theme bg-surface-container border border-surface-bright rounded-md text-on-surface shadow-2xl p-6 font-body-md max-w-md">
                <DialogHeader className="space-y-1.5 pb-2 border-b border-surface-bright">
                    <DialogTitle className="font-semibold text-base text-error font-headline-md tracking-wide">
                        DELETE_PROJECT
                    </DialogTitle>
                    <DialogDescription className="text-xs text-secondary font-label-md">
                        Are you sure you want to delete the project <strong className="text-on-surface font-semibold">"{projectName}"</strong>? This action is permanent and cannot be undone. All associated files, databases, and message history will be permanently deleted.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className="mt-6 flex items-center justify-end gap-2.5">
                    <Button
                        type="button"
                        disabled={isSubmitting}
                        className="border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8 px-4"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        disabled={isSubmitting}
                        className="bg-error text-on-error hover:bg-error/100 font-semibold transition-all cursor-pointer font-label-md text-xs h-8 px-4 rounded-sm hover:shadow-[0_0_12px_rgba(255,180,171,0.25)]"
                        onClick={onConfirm}
                    >
                        {isSubmitting ? "Deleting..." : "Delete Project"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

const ContinueCard = ({ 
    data, 
    onDelete 
}: {
    data: Doc<"projects">;
    onDelete: (id: Id<"projects">, name: string) => void;
}) => {
    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div className="flex flex-col gap-2 relative group/card w-full">
                    <span className="text-xs text-secondary font-label-md uppercase tracking-wider">
                        Last edited project
                    </span>
                    <div className="relative w-full">
                        <Button
                            variant="ghost"
                            asChild
                            className="h-auto items-start justify-start p-4 bg-surface border border-surface-bright flex flex-col gap-2 rounded-md hover:bg-surface-container-high/65 transition-all cursor-pointer w-full text-on-surface hover:text-primary pr-12"
                        >
                            <Link href={`/projects/${data._id}`} className="group">
                                <div className="flex items-center justify-between w-full">
                                    <div className="flex items-center gap-2">
                                        {getProjectsIcon(data)}
                                        <span className="text-base font-semibold truncate text-primary font-headline-md">{data.name}</span>
                                    </div>
                                    <ArrowRightIcon className="size-4 text-secondary group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                                </div>
                                <span className="text-xs text-secondary/60 font-code-sm">
                                    {formatTimestamp(data.updatedAt)}
                                </span>
                            </Link>
                        </Button>
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                onDelete(data._id, data.name);
                            }}
                            className="absolute right-4 bottom-4 p-1.5 rounded-sm hover:bg-surface-container-highest text-secondary hover:text-error transition-all opacity-0 group-hover/card:opacity-100 cursor-pointer z-10"
                            title="Delete Project"
                        >
                            <Trash2Icon className="size-4" />
                        </button>
                    </div>
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="batcave-theme bg-surface-container border border-surface-bright text-on-surface rounded-md font-body-md w-48 shadow-2xl p-1.5">
                <ContextMenuItem
                    onClick={() => onDelete(data._id, data.name)}
                    className="text-error hover:text-error-container focus:bg-error-container/20 focus:text-error font-label-md text-xs cursor-pointer flex items-center justify-between py-1.5 px-2.5 rounded-sm transition-colors"
                >
                    <span>Delete Project</span>
                    <Trash2Icon className="size-3.5" />
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}

const ProjectItem = ({ 
    data, 
    onDelete 
}: {
    data: Doc<"projects">;
    onDelete: (id: Id<"projects">, name: string) => void;
}) => {
    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div className="relative group/item w-full">
                    <Link href={`/projects/${data._id}`}
                        className="text-sm text-secondary font-medium hover:text-primary py-1.5 pl-2 pr-10 flex items-center justify-between w-full border-b border-surface-bright/40 hover:bg-surface-container-high/40 transition-all rounded-sm">
                        <div className="flex items-center gap-2">
                            {getProjectsIcon(data)}
                            <span className="truncate">{data.name}</span>
                        </div>
                        <span className="text-xs text-secondary/50 font-code-sm group-hover/item:hidden">
                            {formatTimestamp(data.updatedAt)}
                        </span>
                    </Link>
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            onDelete(data._id, data.name);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-sm hover:bg-surface-container-highest text-secondary hover:text-error transition-all opacity-0 group-hover/item:opacity-100 cursor-pointer z-10"
                        title="Delete Project"
                    >
                        <Trash2Icon className="size-3.5" />
                    </button>
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="batcave-theme bg-surface-container border border-surface-bright text-on-surface rounded-md font-body-md w-48 shadow-2xl p-1.5">
                <ContextMenuItem
                    onClick={() => onDelete(data._id, data.name)}
                    className="text-error hover:text-error-container focus:bg-error-container/20 focus:text-error font-label-md text-xs cursor-pointer flex items-center justify-between py-1.5 px-2.5 rounded-sm transition-colors"
                >
                    <span>Delete Project</span>
                    <Trash2Icon className="size-3.5" />
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
};

const getProjectsIcon = (project: Doc<"projects">) => {
    if (project.importStatus === "completed")
        return <FaGithub className="size-3.5 text-secondary" />
    if (project.importStatus === "failed")
        return <AlertCircleIcon className="size-3.5 text-error" />
    if (project.importStatus === "importing")
        return <Loader2Icon className="size-3.5 text-primary-fixed-dim animate-spin" />

    return <GlobeIcon className="size-3.5 text-secondary" />
}

export const ProjectsList = ({
    onViewAll
}: ProjectsListProps) => {
    const projects = useProjectsPartial(6);
    const deleteProject = useDeleteProject();

    const [deleteTarget, setDeleteTarget] = useState<{ id: Id<"projects">; name: string } | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    if (projects === undefined) {
        return <Spinner className="size-4 text-primary-fixed-dim" />
    }
    const [mostRecent, ...rest] = projects;

    const handleDeleteClick = (id: Id<"projects">, name: string) => {
        setDeleteTarget({ id, name });
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setIsDeleting(true);
        try {
            await deleteProject({ id: deleteTarget.id });
            toast.success(`Project "${deleteTarget.name}" deleted.`);
            setDeleteTarget(null);
        } catch {
            toast.error("Failed to delete project.");
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <div className="flex flex-col gap-4 batcave-theme font-body-md text-on-surface">
            {mostRecent ? <ContinueCard data={mostRecent} onDelete={handleDeleteClick} /> : null}
            {rest.length > 0 && (
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 border-b border-surface-bright pb-1">
                        <span className="text-xs text-secondary font-label-md uppercase tracking-wider">
                            Recent Projects
                        </span>
                        <button
                            onClick={onViewAll}
                            className="flex items-center gap-2 text-secondary text-xs hover:text-primary transition-all font-label-md uppercase tracking-wider"
                        >
                            <span>View All</span>
                            <Kbd className="bg-surface-container border border-surface-bright text-secondary font-code-sm text-[10px]">Ctrl+Shift+V</Kbd>
                        </button>
                    </div>
                    <ul className="flex flex-col gap-1">
                        {rest.map((project) => (
                            <ProjectItem key={project._id} data={project} onDelete={handleDeleteClick} />
                        ))}
                    </ul>
                </div>
            )}
            <DeleteConfirmDialog
                open={deleteTarget !== null}
                projectName={deleteTarget?.name || ""}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                isSubmitting={isDeleting}
            />
        </div>
    )
};