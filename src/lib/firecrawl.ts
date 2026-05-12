import Firecrawl from "@mendable/firecrawl-js"
export const firecrawl = new Firecrawl({
    apiKey: process.env.FIRECRAWL_API_KEY!,
   // baseUrl: process.env.NEXT_PUBLIC_FIRECRAWL_BASE_URL!,
})