"use client";
import { Button } from "@/components/ui/button";
import { Id } from "../../../../../convex/_generated/dataModel";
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
import { UserButton } from "@clerk/nextjs";
import { useProject, useRenameProject } from "../hooks/use-projects";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,  
    TooltipProvider
} from "@/components/ui/tooltip"
import { CloudCheckIcon, LoaderIcon } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
const font = Poppins({
  subsets: ['latin'],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
})
export const Navbar = ({
    projectId,
}: {
    projectId: Id<"projects">;
}) => {
    const project = useProject(projectId);
    const renameProject = useRenameProject(projectId);
    const [isRenaming, setIsRenaming] = useState(false);
    const [name,setName] = useState("");
    const handleStartRename = () => {
        if(!project) return;
        setName(project?.name || "");
        setIsRenaming(true);
    };
    const handleSubmit=()=>{
        if(!project) return;
        setIsRenaming(false);
        if(!name.trim||name.trim() === project?.name){
            return;
        }
        renameProject({id : project._id, name : name.trim()});
    };
    const handleKeyDown = (e:React.KeyboardEvent) => {
        if(e.key === "Escape") {
            setIsRenaming(false);
            setName("");
        }
        if(e.key === "Enter") {
            handleSubmit();
        }
    }
    return (
        <div className='flex justify-between item-center gap-x-2 p-2 bg-sidebar border-b'>
            <div className='flex items-center gap-x-2'>
              <Breadcrumb>
              <BreadcrumbList className="gap-0!">
              <BreadcrumbItem>
              <BreadcrumbLink
              className="flex items-center gap-1.5"
              asChild
              >
                <Button variant="ghost"
                className="w-fit! p-1.5! h-7!"
                asChild>
                    <Link href="/">
                    <Image
                    src="/logo.svg"
                    alt="logo"
                    width={20}
                    height={20}
                    />
                    <span className={cn("text-sm font-medium",font.variable)}>
                        Minutes
                    </span>
                    </Link>
                    
                </Button>
              </BreadcrumbLink>
              </BreadcrumbItem>
              
              <BreadcrumbSeparator className="ml-0! mr-1"/>
              <BreadcrumbItem>
              {isRenaming?(
                <input
                autoFocus
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onFocus={(e)=> e.currentTarget.select()}
                onBlur={handleSubmit}
                onKeyDown={handleKeyDown}
                className="text-sm bg-transparent text-foreground outline-none focus:ring-1 focus:ring-inset focus:ring-ring font-medium max-w-40 truncate"
                />
              ):(
                <BreadcrumbPage 
                onClick={handleStartRename}
                className="text-sm cursor-pointer hover:text-primary font-medium max-w-40 truncate">
                 {project?.name || "Loading..."}
                </BreadcrumbPage>
              )}
              </BreadcrumbItem>
              </BreadcrumbList>
              </Breadcrumb> 
              {project?.importStatus=="importing"?(
                <TooltipProvider>
                <Tooltip>
                <TooltipTrigger asChild>
                    <LoaderIcon className="h-4 w-4 animate-spin text-muted-foreground"/>
                </TooltipTrigger>
                <TooltipContent>Importing...</TooltipContent>
               </Tooltip>
               </TooltipProvider>
              ):(
                project?.updatedAt &&(
                    <TooltipProvider>
                <Tooltip>
                <TooltipTrigger asChild>
                <CloudCheckIcon className="size-4 text-muted-foreground"/>
                </TooltipTrigger>
                <TooltipContent>Saved{" "}
                    {project?.updatedAt ? formatDistanceToNow(
                        project.updatedAt,
                        {addSuffix:true}
                    ):"Unknown"}
                </TooltipContent>
               </Tooltip>
               </TooltipProvider>
                )
              )}
               
            </div>
            <div className="flex item-center gap-2">
                <UserButton/>
            </div>
        </div>
    );
}