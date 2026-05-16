import { Spinner } from "@/components/ui/spinner";
import { ProjectLayout } from "../../../components/features/projects/components/project-id-layout";
import { Id } from "../../../../convex/_generated/dataModel";

const Layout = async ({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ projectId: Id<"projects"> }>;
}) => {
    const { projectId } = await params;


    return (
        <ProjectLayout projectId={projectId}>

            {children}
        </ProjectLayout>
    );
}
export default Layout;