import type { Metadata, Viewport } from "next";
import { SiteDocument } from "@/components/site-document";
import { buildSiteMetadata } from "@/lib/seo";
import "../globals.css";

export const viewport: Viewport = {
  themeColor: "#000000",
};

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("fr");
}

// Root layout of the French site (/).
export default function FrenchRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="fr">{children}</SiteDocument>;
}
