import Link from "next/link";
import { SiteImage } from "@/components/site-image";
import { ArrowRight } from "lucide-react";
import type { Locale } from "@/lib/cms-types";

interface PropertyTypeCardProps {
  propertyType: {
    label: string;
    slug: string;
    imageUrl?: string | null;
  };
  count: number;
  href: string;
  locale?: Locale;
}

export function PropertyTypeCard({ propertyType, count, href, locale = "fr" }: PropertyTypeCardProps) {
  const propertyLabel = locale === "en"
    ? count === 1 ? "property" : "properties"
    : count === 1 ? "bien" : "biens";

  return (
    <Link href={href} className="group relative block aspect-[3/4] overflow-hidden">
      <SiteImage
        src={propertyType.imageUrl}
        alt={propertyType.label}
        fill
        sizes="(min-width: 1024px) 240px, (min-width: 768px) 33vw, 50vw"
        className="object-cover transition-transform duration-700 group-hover:scale-110"
      />

      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
      <div className="absolute inset-0 border-2 border-transparent group-hover:border-gold transition-colors duration-500" />

      <div className="absolute inset-0 flex flex-col justify-end p-6">
        <div className="transform transition-transform duration-500 group-hover:-translate-y-2">
          <h3 className="font-serif text-2xl text-white mb-1">{propertyType.label}</h3>
          <p className="text-white/60 text-sm mb-4">
            {count} {propertyLabel}
          </p>

          <div className="flex items-center gap-2 text-gold opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            <span className="text-sm font-medium tracking-wide uppercase">
              {locale === "en" ? "Explore" : "Explorer"}
            </span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </div>
      </div>
    </Link>
  );
}
