import type { Metadata, Viewport } from "next";
import { SiteDocument } from "@/components/site-document";
import { buildSiteMetadata } from "@/lib/seo";
import "../globals.css";

export const viewport: Viewport = {
  themeColor: "#000000",
};

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("en");
}

// Root layout of the English site (/en).
export default function EnglishRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="en">{children}</SiteDocument>;
}
