import { Spinner } from "@/components/ui/spinner";

export const AuthLoadingView = () => {
    return (
        <div className="flex items-center justify-center h-screen bg-surface-container-lowest text-on-surface batcave-theme">
            <Spinner className="h-12 w-12 text-primary-container" />
        </div>
    );
};