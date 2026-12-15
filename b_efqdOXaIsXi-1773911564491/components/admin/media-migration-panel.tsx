"use client";

import { useRef, useState } from "react";
import {
  mediaMigrationCopyAction,
  mediaMigrationStatusAction,
  mediaMigrationSwapAction,
  mediaMigrationUndoAction,
} from "@/app/admin/media-migration-actions";
import { Progress } from "@/components/ui/progress";
import type { MediaMigrationStatus } from "@/lib/media-migration";

function formatBytes(bytes: number) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} Go`;
  return `${Math.round(bytes / 1e6)} Mo`;
}

const buttonClass =
  "rounded-md border border-border px-4 py-2 text-sm transition-colors hover:border-gold disabled:cursor-not-allowed disabled:opacity-50";
const primaryClass =
  "rounded-md bg-foreground px-4 py-2 text-sm text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";

export function MediaMigrationPanel({ initialStatus }: { initialStatus: MediaMigrationStatus }) {
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState<"" | "copy" | "scan" | "swap" | "undo">("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const stopRequested = useRef(false);

  const { files, links } = status;
  const toCopy = Math.max(0, files.total - files.missing);
  const percent = toCopy ? Math.round((files.copied / toCopy) * 100) : 0;
  const copyDone = files.total > 0 && files.copied >= toCopy;
  const canSwap = status.ready && links.supabase > 0 && files.linkedPending === 0;

  async function rescan() {
    setBusy("scan");
    const result = await mediaMigrationStatusAction();
    if (result.ok) setStatus(result.data);
    else setMessage({ tone: "error", text: result.message });
    setBusy("");
  }

  async function startCopy() {
    setBusy("copy");
    setMessage(null);
    stopRequested.current = false;
    let error = "";
    while (!stopRequested.current) {
      const result = await mediaMigrationCopyAction();
      if (!result.ok) {
        error = result.message;
        break;
      }
      const { copiedNow, failedNow, remaining } = result.data;
      setStatus((current) => ({
        ...current,
        files: { ...current.files, copied: current.files.copied + copiedNow },
      }));
      if (remaining === 0) break;
      if (copiedNow === 0 && failedNow > 0) {
        error = "Aucun fichier n'a pu être copié dans ce lot. Voyez les erreurs ci-dessous, puis relancez.";
        break;
      }
    }
    const refreshed = await mediaMigrationStatusAction();
    if (refreshed.ok) setStatus(refreshed.data);
    setMessage(error ? { tone: "error", text: error } : null);
    setBusy("");
  }

  async function swap() {
    if (
      !window.confirm(
        `Remplacer ${links.supabase} lien(s) Supabase par ${status.targetOrigin} ? Une copie de chaque lien est gardée : vous pourrez annuler.`
      )
    ) {
      return;
    }
    setBusy("swap");
    const result = await mediaMigrationSwapAction();
    setMessage(
      result.ok
        ? { tone: "ok", text: `Liens basculés dans ${result.data.items} élément(s). Vérifiez le site public.` }
        : { tone: "error", text: result.message }
    );
    await rescan();
  }

  async function undo() {
    if (!window.confirm("Remettre les liens Supabase tels qu'avant la bascule ?")) return;
    setBusy("undo");
    const result = await mediaMigrationUndoAction();
    setMessage(
      result.ok
        ? {
            tone: "ok",
            text:
              `${result.data.restored} élément(s) remis comme avant.` +
              (result.data.skipped
                ? ` ${result.data.skipped} élément(s) modifié(s) depuis la bascule ont été laissés tels quels.`
                : ""),
          }
        : { tone: "error", text: result.message }
    );
    await rescan();
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5 text-sm">
        <p className="font-medium text-foreground">Rien n&apos;est supprimé de Supabase.</p>
        <p className="mt-1 text-muted-foreground">
          Les fichiers restent sur Supabase tant que vous ne les effacez pas vous-même. La bascule des liens
          garde une copie de chaque lien et peut être annulée.
        </p>
        <dl className="mt-4 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Source</dt>
          <dd className="break-all">{status.sourcePrefix || "non configurée"}</dd>
          <dt className="text-muted-foreground">Destination</dt>
          <dd className="break-all">{status.targetOrigin || "non configurée"}</dd>
        </dl>
        {status.problems.map((problem) => (
          <p key={problem} className="mt-3 text-destructive">
            {problem}
          </p>
        ))}
      </div>

      {message ? (
        <p
          role="status"
          className={`rounded-md border px-4 py-3 text-sm ${
            message.tone === "error" ? "border-destructive text-destructive" : "border-gold text-foreground"
          }`}
        >
          {message.text}
        </p>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-serif text-xl text-foreground">1. Copier les fichiers vers R2</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Chaque fichier est copié puis vérifié (même taille des deux côtés). La copie avance par petits lots :
          gardez cette page ouverte. Vous pouvez la mettre en pause et reprendre.
        </p>
        <div className="mt-4 space-y-2">
          <Progress value={percent} />
          <p className="text-sm">
            {files.copied} / {toCopy} fichiers copiés ({percent} %)
            {files.bytes ? ` · ${formatBytes(files.copiedBytes)} sur ${formatBytes(files.bytes)}` : ""}
          </p>
          {files.missing ? (
            <p className="text-sm text-muted-foreground">
              {files.missing} fichier(s) introuvable(s) sur Supabase : leurs liens sont déjà cassés aujourd&apos;hui.
            </p>
          ) : null}
          {!status.bucketListed && status.ready ? (
            <p className="text-sm text-muted-foreground">
              Liste du stockage Supabase illisible : seuls les fichiers utilisés par le site sont copiés.
            </p>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {busy === "copy" ? (
            <button type="button" className={buttonClass} onClick={() => (stopRequested.current = true)}>
              Pause
            </button>
          ) : (
            <button
              type="button"
              className={primaryClass}
              disabled={!status.ready || copyDone || Boolean(busy)}
              onClick={startCopy}
            >
              {files.copied ? "Reprendre la copie" : "Démarrer la copie"}
            </button>
          )}
          <button type="button" className={buttonClass} disabled={Boolean(busy)} onClick={rescan}>
            {busy === "scan" ? "Analyse…" : "Relancer l'analyse"}
          </button>
        </div>
        {status.errors.length ? (
          <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
            {status.errors.map((item) => (
              <li key={item.key} className="break-all">
                <span className="text-foreground">{item.key}</span> : {item.error}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-serif text-xl text-foreground">2. Basculer les liens du site</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {links.supabase
            ? `${links.supabase} lien(s) Supabase dans ${links.items} élément(s) (annonces, pages, agents, logo, médiathèque, traductions).`
            : "Aucun lien Supabase dans la base."}
          {links.r2 ? ` ${links.r2} lien(s) pointent déjà vers R2.` : ""}
        </p>
        {files.linkedPending ? (
          <p className="mt-2 text-sm">
            Disponible quand la copie est finie : {files.linkedPending} fichier(s) utilisé(s) restent à copier.
          </p>
        ) : null}
        {links.otherSupabase ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {links.otherSupabase} autre(s) lien(s) Supabase d&apos;un format différent ne seront pas modifiés.
          </p>
        ) : null}
        <button
          type="button"
          className={`${primaryClass} mt-4`}
          disabled={!canSwap || Boolean(busy)}
          onClick={swap}
        >
          {busy === "swap" ? "Bascule…" : "Basculer les liens vers R2"}
        </button>
      </section>

      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-serif text-xl text-foreground">3. Annuler si besoin</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {status.lastSwap
            ? `Dernière bascule le ${new Date(status.lastSwap.at).toLocaleString("fr-FR")} : ${status.lastSwap.items} élément(s) modifié(s).`
            : "Aucune bascule à annuler."}
        </p>
        <button
          type="button"
          className={`${buttonClass} mt-4`}
          disabled={!status.lastSwap || Boolean(busy)}
          onClick={undo}
        >
          {busy === "undo" ? "Annulation…" : "Annuler la bascule"}
        </button>
      </section>
    </div>
  );
}
