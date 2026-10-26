"use client";

import { useFormStatus } from "react-dom";

interface AdminDeleteSubmitProps {
  idleLabel?: string;
  pendingLabel?: string;
  /** Asked before submitting; deletions are permanent, so a stray click must not delete. */
  confirmMessage?: string;
}

export function AdminDeleteSubmit({
  idleLabel = "Supprimer",
  pendingLabel = "Suppression...",
  confirmMessage = "Supprimer définitivement cet élément ? Cette action est irréversible.",
}: AdminDeleteSubmitProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(event) => {
        if (!window.confirm(confirmMessage)) {
          event.preventDefault();
        }
      }}
      className="rounded-md border border-border px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground transition-colors hover:border-destructive hover:text-destructive disabled:cursor-not-allowed disabled:opacity-70"
      aria-live="polite"
    >
      {pending ? pendingLabel : idleLabel}
    </button>
  );
}
