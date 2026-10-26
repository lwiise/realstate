import { notFound } from "next/navigation";
import { PageContentForm } from "@/components/admin/page-content-form";
import { TranslationStatus } from "@/components/admin/translation-status";
import { getMediaLibrary, getPageContent } from "@/lib/admin-cms";
import type { PageKey } from "@/lib/cms-types";
import type { AnyPageRecord } from "@/lib/cms-types";

interface AdminPageContentPageProps {
  params: Promise<{ pageKey: string }>;
}

const validPageKeys: PageKey[] = [
  "home",
  "buy",
  "rent",
  "daily-rent",
  "about",
  "contact",
];

const pageLabels: Record<PageKey, string> = {
  home: "l’accueil",
  buy: "la page acheter",
  rent: "la page louer",
  "daily-rent": "la location journalière",
  about: "la page à propos",
  contact: "la page contact",
};

export default async function AdminPageContentPage({
  params,
}: AdminPageContentPageProps) {
  const { pageKey } = await params;

  if (!validPageKeys.includes(pageKey as PageKey)) {
    notFound();
  }

  const key = pageKey as PageKey;
  const [page, mediaAssets] = await Promise.all([getPageContent(key), getMediaLibrary()]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Contenu des pages</p>
        <h1 className="mt-2 font-serif text-3xl text-foreground">
          Modifier {pageLabels[key]}
        </h1>
      </div>

      <TranslationStatus entityType="page-content" entityId={key} />

      <PageContentForm page={page as AnyPageRecord} mediaAssets={mediaAssets} />
    </div>
  );
}
