import { Spinner } from "@/components/ui/spinner";
import { ProjectLayout } from "../../../features/projects/components/project-id-layout";
import { Id } from "../../../../convex/_generated/dataModel";

const Layout = async ({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ projectId: string }>;
}) => {
    const { projectId } = await params;


    return (
        <ProjectLayout projectId={projectId as Id<"projects">}>

            {children}
        </ProjectLayout>
    );
}
export default Layout;