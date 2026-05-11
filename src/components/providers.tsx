'use client';
import{ClerkProvider, SignInButton, SignUpButton, useAuth, UserButton} from "@clerk/nextjs";
import { Authenticated, ConvexReactClient,Unauthenticated,AuthLoading } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { url } from "inspector/promises";
import { ThemeProvider } from "./ui/theme-provider";
import { UnauthenticatedView } from "./features/auth/components/unauthenticated_view";
import { AuthLoadingView } from "./features/auth/components/auth-loading-view";

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

export const Providers =({children}: {children: React.ReactNode}) => {
    return (
        <ClerkProvider>
            <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
                  <ThemeProvider 
                        attribute="class" 
                        defaultTheme="dark" 
                        enableSystem disableTransitionOnChange>
                <Authenticated>
               <UserButton/>
               {children}
                </Authenticated>
                <Unauthenticated>
                    <SignInButton/>
                    <SignUpButton/>
                    <UnauthenticatedView/>
                    </Unauthenticated>
                    <AuthLoading>
                        <AuthLoadingView/>
                        
                    </AuthLoading>
                     
                </ThemeProvider>
                </ConvexProviderWithClerk>        
                </ClerkProvider>
    );
};