import { ShieldAlertIcon } from "lucide-react";

import{
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemMedia,
    ItemTitle,
} from "@/components/ui/item";
import { SignInButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";

export const UnauthenticatedView = () => {
    return (
        <div className="flex items-center justify-center h-screen bg-surface-container-lowest text-on-surface font-body-md batcave-theme">
            <div className="w-full max-w-md bg-surface-container border border-surface-bright rounded-xl shadow-2xl p-6">
                <Item variant="outline" className="border-surface-bright bg-surface-container-low">
                    <ItemMedia variant="icon" className="text-primary-container">
                    <ShieldAlertIcon/>
                    </ItemMedia>
                    <ItemContent>
                    <ItemTitle className="text-on-surface font-semibold">Not Authenticated</ItemTitle>
                    
                    <ItemDescription className="text-on-surface-variant">Please sign in to access this feature.</ItemDescription>
                </ItemContent>
                <ItemActions>
                    <SignInButton >
                        <Button variant="outline" size="sm" className="border-surface-bright text-on-surface hover:bg-surface-bright">
                        Sign In
                        </Button>
                        </SignInButton>
                </ItemActions>
                    </Item>
            </div>
            </div>
    );
}