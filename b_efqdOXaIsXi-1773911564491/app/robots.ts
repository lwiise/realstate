import type { MetadataRoute } from "next";
import { getSiteSettings } from "@/lib/cms";
import { resolveSiteOrigin } from "@/lib/site-url";

export const revalidate = 3600;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const siteSettings = await getSiteSettings().catch(() => null);
  const origin = resolveSiteOrigin(siteSettings?.siteUrl);

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/en/admin", "/api/"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
