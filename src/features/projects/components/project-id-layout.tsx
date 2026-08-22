'use client';
import { useState, useEffect, useCallback } from "react";
import { Allotment } from "allotment";
import { Navbar } from "./navbar";
import { Id } from "../../../../convex/_generated/dataModel";
import "allotment/dist/style.css";
import { ConversationSidebar } from "@/features/conversations/components/conversations-sidebar";

const MIN_SIDEBAR_WIDTH = 250;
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
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);

    const toggleSidebar = useCallback(() => {
        setIsSidebarOpen((prev) => !prev);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Avoid triggering when user is typing in input/textarea
            const activeElement = document.activeElement;
            const isInputFocused =
                activeElement?.tagName === "INPUT" ||
                activeElement?.tagName === "TEXTAREA" ||
                activeElement?.getAttribute("contenteditable") === "true";

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && !isInputFocused) {
                e.preventDefault();
                toggleSidebar();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [toggleSidebar]);

    return (
        <div className='w-full h-screen flex flex-col batcave-theme bg-surface-container-lowest text-on-surface font-body-md select-none'>
            <Navbar
                projectId={projectId}
                isSidebarOpen={isSidebarOpen}
                onToggleSidebar={toggleSidebar}
            />
            <div className="flex-1 flex overflow-hidden bg-[#0A0A0B]">
                <Allotment
                    className="flex-1"
                    defaultSizes={[
                        DEFAULT_MAIN_SIZE,
                        DEFAULT_CONVERSATION_SIDEBAR_WIDTH
                    ]}
                >
                    <Allotment.Pane minSize={400}>
                        {children}
                    </Allotment.Pane>
                    <Allotment.Pane
                        snap
                        visible={isSidebarOpen}
                        minSize={MIN_SIDEBAR_WIDTH}
                        maxSize={MAX_SIDEBAR_WIDTH}
                        preferredSize={DEFAULT_CONVERSATION_SIDEBAR_WIDTH}
                    >
                        <ConversationSidebar
                            projectId={projectId}
                            onClose={() => setIsSidebarOpen(false)}
                        /> 
                    </Allotment.Pane>
                </Allotment>
            </div>
        </div>
    );
};