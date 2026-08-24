IMPORTANT: Use the SAME Convex deployment for development, preview AND production.

The production Convex deployment must be:

https://blissful-perch-707.convex.cloud

Convex deployment:
blissful-perch-707

Do NOT use:
- keen-perch-320
- veracious-butterfly-661

Final architecture:

Local Development
    ↓
blissful-perch-707.convex.cloud

Vercel Preview
    ↓
blissful-perch-707.convex.cloud

Vercel Production
    ↓
blissful-perch-707.convex.cloud

TASK:

1. Configure Vercel Production environment variables:

NEXT_PUBLIC_CONVEX_URL=https://blissful-perch-707.convex.cloud

NEXT_PUBLIC_CONVEX_SITE_URL=https://blissful-perch-707.convex.site

2. Configure Vercel Preview with the SAME values:

NEXT_PUBLIC_CONVEX_URL=https://blissful-perch-707.convex.cloud

NEXT_PUBLIC_CONVEX_SITE_URL=https://blissful-perch-707.convex.site

3. Keep local development pointing to:

https://blissful-perch-707.convex.cloud

4. Find and remove any configuration that causes Vercel to deploy/use:

https://keen-perch-320.convex.cloud

5. Remove any production configuration referencing:

veracious-butterfly-661

6. Check package.json, vercel.json, convex.json, Convex configuration and deployment scripts.

7. If the build currently runs:

npx convex deploy --cmd "npm run build"

make sure it does NOT automatically create/select a separate preview deployment for production.

8. IMPORTANT:
Do not create another Convex deployment for Vercel production.

The existing blissful-perch-707 deployment is the single shared deployment.

9. Keep Clerk configuration consistent with the existing Convex auth configuration.

CLERK_JWT_ISSUER_DOMAIN:

https://accurate-ocelot-24.clerk.accounts.dev

10. Do NOT change the Clerk issuer to golden-starling-86.

11. Do NOT expose secrets such as:
CLERK_SECRET_KEY
CONVEX_INTERNAL_KEY

12. Verify that the Convex auth configuration works with the Clerk instance.

13. After changes, run:

npm run build

and then deploy.

14. Inspect the Vercel build log.

SUCCESS:

The production deployment must use:

https://blissful-perch-707.convex.cloud

There must be NO production usage of:

keen-perch-320
veracious-butterfly-661

Final configuration:

Vercel
  ↓
Next.js
  ↓
https://blissful-perch-707.convex.cloud
  ↓
Convex Auth
  ↓
https://accurate-ocelot-24.clerk.accounts.dev