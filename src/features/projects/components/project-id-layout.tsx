'use client';
import {Allotment} from "allotment"
import { Navbar } from "./navbar";
import { Id } from "../../../../convex/_generated/dataModel";
import "allotment/dist/style.css";
import { ConversationSidebar } from "@/features/conversations/components/conversations-sidebar";

const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 800;
const DEFAULT_CONVERSATION_SIDEBAR_WIDTH = 400;
const DEFAULT_MAIN_SIZE = 1000;


export const ProjectLayout = ({
    children,
    projectId,
}: {
    children: React.ReactNode;
    projectId: Id<'projects'>;
}) => {

    return (
        <div className='w-full h-screen flex flex-col batcave-theme bg-surface-container-lowest text-on-surface font-body-md select-none'>
            <Navbar projectId={projectId}/>
            <div className="flex-1 flex overflow-hidden bg-[#0A0A0B]">
            <Allotment
            className="flex-1"
            defaultSizes={[DEFAULT_CONVERSATION_SIDEBAR_WIDTH,
                DEFAULT_MAIN_SIZE
            ]}>
                <Allotment.Pane
                snap
                minSize={MIN_SIDEBAR_WIDTH}
                maxSize={MAX_SIDEBAR_WIDTH}
                preferredSize={DEFAULT_CONVERSATION_SIDEBAR_WIDTH}
                >
                 <ConversationSidebar projectId={projectId}/> 
                </Allotment.Pane>
                <Allotment.Pane>
                     {children}
                </Allotment.Pane>
                 
            </Allotment>
           
            </div>
           
        </div>
    );
}