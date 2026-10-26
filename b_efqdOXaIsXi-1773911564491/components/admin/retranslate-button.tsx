"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retranslateEntityAction } from "@/app/admin/actions";
import type { TranslatableEntityType } from "@/lib/translation-service";

// Re-translates without leaving the page: the old form-submit + redirect reloaded the
// page and wiped any unsaved edits in the form below.
export function RetranslateButton({ entityType, entityId }: { entityType: TranslatableEntityType; entityId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  const run = () => {
    setMessage("");
    startTransition(async () => {
      try {
        const result = await retranslateEntityAction(entityType, entityId);
        setMessage(result.status === "translated" ? "" : result.error || "La traduction a échoué.");
      } catch {
        setMessage("La traduction a échoué (connexion ou serveur). Réessayez.");
      }
      router.refresh();
    });
  };

  return (
    <div className="ml-auto flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Traduction en cours..." : "Re-traduire en anglais"}
      </button>
      {message ? <span className="max-w-sm text-right text-xs text-red-600">{message}</span> : null}
    </div>
  );
}
