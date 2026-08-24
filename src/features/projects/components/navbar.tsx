"use client";
import { Button } from "@/components/ui/button";
import { Id } from "../../../../convex/_generated/dataModel";
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Poppins } from "next/font/google";
import { cn } from "@/lib/utils";
import { useAuth, SignInButton, UserButton } from "@clerk/nextjs";
import { useProject, useRenameProject } from "../hooks/use-projects";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
    TooltipProvider
} from "@/components/ui/tooltip"
import { CloudCheckIcon, LoaderIcon, PanelRightClose, PanelRightOpen, Sparkles } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
const font = Poppins({
    subsets: ['latin'],
    weight: ["400", "500", "600", "700"],
    variable: "--font-poppins",
})
export const Navbar = ({
    projectId,
    isSidebarOpen,
    onToggleSidebar,
}: {
    projectId: Id<"projects">;
    isSidebarOpen?: boolean;
    onToggleSidebar?: () => void;
}) => {
    const { isSignedIn } = useAuth();
    const project = useProject(projectId);
    const renameProject = useRenameProject();
    const [isRenaming, setIsRenaming] = useState(false);
    const [name, setName] = useState("");
    const handleStartRename = () => {
        if (!project) return;
        setName(project?.name || "");
        setIsRenaming(true);
    };
    const handleSubmit = () => {
        if (!project) return;
        setIsRenaming(false);
        if (!name.trim || name.trim() === project?.name) {
            return;
        }
        renameProject({ id: project._id, name: name.trim() });
    };
    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Escape") {
            setIsRenaming(false);
            setName("");
        }
        if (e.key === "Enter") {
            handleSubmit();
        }
    }
    return (
        <div className='flex justify-between items-center gap-x-2 px-4 h-12 bg-surface-container-lowest border-b border-surface-bright batcave-theme select-none font-body-md'>
            <div className='flex items-center gap-x-2'>
                <Breadcrumb>
                    <BreadcrumbList className="gap-0!">
                        <BreadcrumbItem>
                            <BreadcrumbLink
                                className="flex items-center gap-1.5"
                                asChild
                            >
                                <Button variant="ghost"
                                    className="w-fit! p-1.5! h-8! text-secondary hover:text-primary hover:bg-surface-container-high/40 transition-colors cursor-pointer"
                                    asChild>
                                    <Link href="/">
                                        <Image
                                            src="/logo.svg"
                                            alt="logo"
                                            width={20}
                                            height={20}
                                        />
                                        <span className={cn("text-sm font-medium text-primary tracking-wide", font.variable)}>
                                            Minutes
                                        </span>
                                    </Link>

                                </Button>
                            </BreadcrumbLink>
                        </BreadcrumbItem>

                        <BreadcrumbSeparator className="ml-0! mr-1 text-surface-bright" />
                        <BreadcrumbItem>
                            {isRenaming ? (
                                <input
                                    autoFocus
                                    type="text"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onBlur={handleSubmit}
                                    onKeyDown={handleKeyDown}
                                    className="text-sm bg-[#0A0A0B] border border-surface-bright rounded px-2 py-0.5 text-on-surface outline-none focus:ring-1 focus:ring-primary-container font-medium max-w-40 truncate"
                                />
                            ) : (
                                <BreadcrumbPage
                                    onClick={handleStartRename}
                                    className="text-sm cursor-pointer text-primary hover:text-primary/80 font-semibold max-w-40 truncate transition-colors">
                                    {project?.name || "Loading..."}
                                </BreadcrumbPage>
                            )}
                        </BreadcrumbItem>
                    </BreadcrumbList>
                </Breadcrumb>
                {project?.importStatus == "importing" ? (
                    <TooltipProvider>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <LoaderIcon className="h-4 w-4 animate-spin text-primary-fixed-dim" />
                            </TooltipTrigger>
                            <TooltipContent className="bg-surface border border-surface-bright text-on-surface font-label-md">Importing...</TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                ) : (
                    project?.updatedAt && (
                        <TooltipProvider>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <CloudCheckIcon className="size-4 text-primary-fixed-dim/80" />
                                </TooltipTrigger>
                                <TooltipContent className="bg-surface border border-surface-bright text-on-surface font-label-md">Saved{" "}
                                    {project?.updatedAt ? formatDistanceToNow(
                                        project.updatedAt,
                                        { addSuffix: true }
                                    ) : "Unknown"}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    )
                )}

            </div>
            <div className="flex items-center gap-2">
                {onToggleSidebar && (
                    <TooltipProvider>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={onToggleSidebar}
                                    className={cn(
                                        "h-8 px-2.5 flex items-center gap-1.5 border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer rounded text-xs font-medium",
                                        isSidebarOpen && "bg-surface-container-high text-primary border-primary-container/40 shadow-xs"
                                    )}
                                >
                                    <Sparkles className="size-3.5 text-primary-fixed-dim" />
                                    <span>AI Chat</span>
                                    {isSidebarOpen ? (
                                        <PanelRightClose className="size-3.5 opacity-70" />
                                    ) : (
                                        <PanelRightOpen className="size-3.5 opacity-70" />
                                    )}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-surface border border-surface-bright text-on-surface font-label-md">
                                {isSidebarOpen ? "Close AI Chat (Ctrl+B)" : "Open AI Chat (Ctrl+B)"}
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                )}
                {!isSignedIn ? (
                    <SignInButton mode="modal">
                        <Button
                            size="sm"
                            className="h-7.5 px-3 text-xs bg-primary-container text-on-primary hover:opacity-90 font-medium rounded-sm cursor-pointer shadow-xs transition-all"
                        >
                            Sign In
                        </Button>
                    </SignInButton>
                ) : (
                    <UserButton />
                )}
            </div>
        </div>
    );
}