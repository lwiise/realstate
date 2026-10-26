"use client";

import { useSearchParams } from "next/navigation";
import { useFormStatus } from "react-dom";
import { useAdminFormState } from "@/components/admin/admin-form";
import { useAdminUploads } from "@/components/admin/admin-upload-context";

interface AdminFormSubmitProps {
  label: string;
  savedLabel?: string;
}

export function AdminFormSubmit({
  label,
  savedLabel = "Enregistré",
}: AdminFormSubmitProps) {
  const searchParams = useSearchParams();
  const formStatus = useFormStatus();
  const adminForm = useAdminFormState();
  const { pendingUploads } = useAdminUploads();
  const pending = adminForm ? adminForm.pending : formStatus.pending;
  const error = adminForm?.error ?? null;
  const isSaved = searchParams.get("saved") === "1" && !error;
  const isBusy = pending || pendingUploads > 0;

  return (
    <div className="space-y-3">
      {error && !pending ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isBusy}
          className="cta-dark-button rounded-md px-5 py-3 text-xs font-medium uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-70"
        >
          {pending ? "Enregistrement..." : pendingUploads > 0 ? "Téléversement..." : label}
        </button>

        <span
          aria-live="polite"
          className={`text-sm ${
            isBusy
              ? "text-muted-foreground"
              : isSaved
                ? "text-emerald-600"
                : "text-transparent"
          }`}
        >
          {pending
            ? "Enregistrement des modifications..."
            : pendingUploads > 0
              ? "Attendez la fin du téléversement des médias..."
              : isSaved
                ? savedLabel
                : "Enregistré"}
        </span>
      </div>
    </div>
  );
}
