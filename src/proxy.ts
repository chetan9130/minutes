import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

const isPublicRoute = createRouteMatcher([
  '/',
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/projects(.*)',
  '/api/inngest(.*)',
  '/monitoring(.*)',
]);

export default clerkMiddleware(async (auth, req) => {
  // Public routes (Inngest webhook sync, Sentry monitoring, and public pages)
  // are explicitly allowed without blocking or redirecting.
  // clerkMiddleware manages the session handshake and token sync on all requests.
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
};
