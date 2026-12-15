import Link from "next/link";
import { MediaMigrationPanel } from "@/components/admin/media-migration-panel";
import { getMediaMigrationStatus, type MediaMigrationStatus } from "@/lib/media-migration";

export const dynamic = "force-dynamic";

export default async function MediaTransferPage() {
  let status: MediaMigrationStatus;
  try {
    status = await getMediaMigrationStatus();
  } catch (error) {
    console.error("[media-migration] status failed", error);
    status = {
      ready: false,
      problems: [`Analyse impossible : ${error instanceof Error ? error.message : "erreur inconnue"}`],
      sourcePrefix: "",
      targetOrigin: "",
      bucketListed: false,
      files: { total: 0, copied: 0, missing: 0, failed: 0, bytes: 0, copiedBytes: 0, linkedPending: 0 },
      errors: [],
      links: { supabase: 0, items: 0, otherSupabase: 0, r2: 0 },
      lastSwap: null,
    };
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/media" className="text-xs text-muted-foreground hover:text-foreground">
          ← Médiathèque
        </Link>
        <h1 className="mt-2 font-serif text-3xl text-foreground">Transfert des médias vers Cloudflare R2</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Copie les photos et vidéos de Supabase vers Cloudflare R2, puis remplace leurs liens sur le site.
        </p>
      </div>
      <MediaMigrationPanel initialStatus={status} />
    </div>
  );
}
