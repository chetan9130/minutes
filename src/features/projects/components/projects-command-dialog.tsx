import { useState } from "react";
import { useRouter } from "next/navigation";
import { FaGithub } from "react-icons/fa";
import { AlertCircleIcon, GlobeIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import {
    CommandDialog,
    CommandInput,
    CommandList,
    CommandEmpty,
    CommandGroup,
    CommandItem,   
} from "@/components/ui/command";

import { useProjects, useDeleteProject } from "../hooks/use-projects";
import { Doc, Id } from "../../../../convex/_generated/dataModel";
import { DeleteConfirmDialog } from "./projects-list";

interface ProjectsCommandDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const getProjectsIcon = (project: Doc<"projects">) => {
    if (project.importStatus === "completed")
        return <FaGithub className="size-4 text-secondary" />
    if (project.importStatus === "failed")
        return <AlertCircleIcon className="size-4 text-error" />
    if (project.importStatus === "importing")
        return <Loader2Icon className="size-4 text-primary-fixed-dim animate-spin" />

    return <GlobeIcon className="size-4 text-secondary" />
}

export const ProjectsCommandDialog = ({ open, onOpenChange }: ProjectsCommandDialogProps) => {
    const projects = useProjects();
    const router = useRouter();
    const deleteProject = useDeleteProject();

    const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const handleSelect = (projectId: string) => {
        router.push(`/projects/${projectId}`);
        onOpenChange(false);
    }

    const handleDeleteClick = (id: string, name: string) => {
        setDeleteTarget({ id, name });
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setIsDeleting(true);
        try {
            await deleteProject({ id: deleteTarget.id as Id<"projects"> });
            toast.success(`Project "${deleteTarget.name}" deleted.`);
            
            // If the deleted project is the one we are currently viewing, redirect to home
            if (typeof window !== "undefined" && window.location.pathname === `/projects/${deleteTarget.id}`) {
                router.push("/");
            }
            
            setDeleteTarget(null);
            onOpenChange(false);
        } catch {
            toast.error("Failed to delete project.");
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <>
            <CommandDialog 
                open={open} 
                onOpenChange={onOpenChange}
                title="Search Projects"
                description="Search your projects"
                className="batcave-theme bg-surface-container border border-surface-bright text-on-surface rounded-md font-body-md max-w-md"
            >
                <CommandInput placeholder="Search projects..." className="text-on-surface placeholder:text-on-surface-variant/40" />
                <CommandList className="border-t border-surface-bright mt-1">
                    <CommandEmpty className="text-secondary font-label-md py-6 text-center">No projects found</CommandEmpty>
                    <CommandGroup heading="Projects" className="text-secondary font-label-md uppercase tracking-wider">
                        {projects?.map((project: Doc<"projects">) => (
                            <CommandItem key={project._id} 
                                value={`${project.name}-${project._id}`} 
                                onSelect={() => handleSelect(project._id)}
                                className="text-secondary hover:text-primary hover:bg-surface-container-high data-selected:bg-surface-container-high data-selected:text-primary transition-all font-body-md py-2 px-3 border-b border-surface-bright/20 last:border-0 cursor-pointer flex items-center justify-between gap-2 group/item relative"
                            >
                                <div className="flex items-center gap-2 pr-8">
                                    {getProjectsIcon(project)}
                                    <span className="text-sm font-medium">{project.name}</span>
                                </div>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        handleDeleteClick(project._id, project.name);
                                    }}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-sm hover:bg-surface-container-highest text-secondary hover:text-error transition-all opacity-0 group-hover/item:opacity-100 cursor-pointer z-10"
                                    title="Delete Project"
                                >
                                    <Trash2Icon className="size-3.5" />
                                </button>
                            </CommandItem>
                        ))}
                    </CommandGroup>
                </CommandList>
            </CommandDialog>
            <DeleteConfirmDialog
                open={deleteTarget !== null}
                projectName={deleteTarget?.name || ""}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                isSubmitting={isDeleting}
            />
        </>
    )
}