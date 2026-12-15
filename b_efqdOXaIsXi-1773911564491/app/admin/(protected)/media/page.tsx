import Link from "next/link";
import { SiteImage } from "@/components/site-image";
import { getMediaAssets } from "@/lib/admin-cms";

const PAGE_SIZE = 48;

export default async function AdminMediaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const mediaAssets = await getMediaAssets();
  // Paged and resized: the library holds every photo ever uploaded, and showing them all
  // as full-size originals at once made this page extremely slow.
  const pageCount = Math.max(1, Math.ceil(mediaAssets.length / PAGE_SIZE));
  const requestedPage = Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1;
  const page = Math.min(pageCount, Math.max(1, Math.floor(requestedPage)));
  const visibleAssets = mediaAssets.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Medias</p>
        <h1 className="mt-2 font-serif text-3xl text-foreground">Mediatheque</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Televersez les medias directement depuis les champs des editeurs. Chaque ressource
          apparait ici et peut etre reutilisee sur les pages, les annonces et les agents.
        </p>
        <Link
          href="/admin/media/transfer"
          className="mt-3 inline-block rounded-md border border-border px-4 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
        >
          Transfert vers Cloudflare R2
        </Link>
        <p className="mt-2 text-xs text-muted-foreground">
          {mediaAssets.length} média{mediaAssets.length > 1 ? "s" : ""}
          {pageCount > 1 ? ` · page ${page} sur ${pageCount}` : ""}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {visibleAssets.map((asset) => {
          const isVideo = asset.mimeType.startsWith("video/");

          return (
            <div key={asset.id} className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="relative aspect-[4/3] bg-secondary">
                {isVideo ? (
                  <video
                    src={asset.url}
                    className="h-full w-full object-cover"
                    controls
                    playsInline
                    preload="none"
                  />
                ) : (
                  <SiteImage
                    src={asset.url}
                    alt={asset.title}
                    fill
                    sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw"
                    className="object-cover"
                  />
                )}
              </div>
              <div className="space-y-1 px-4 py-3">
                <p className="truncate text-sm font-medium text-foreground">{asset.title}</p>
                <p className="text-xs text-muted-foreground">{isVideo ? "Video" : "Image"}</p>
                <p className="truncate text-xs text-muted-foreground">{asset.url}</p>
              </div>
            </div>
          );
        })}
      </div>

      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link
              href={`/admin/media?page=${page - 1}`}
              className="rounded-md border border-border px-4 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
            >
              Page précédente
            </Link>
          ) : (
            <span />
          )}
          {page < pageCount ? (
            <Link
              href={`/admin/media?page=${page + 1}`}
              className="rounded-md border border-border px-4 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
            >
              Page suivante
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
