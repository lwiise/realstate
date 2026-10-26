"use client";

import { createContext, useContext, useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AdminUploadProvider } from "@/components/admin/admin-upload-context";

export type AdminSaveResult = { ok: true; redirectTo: string } | { ok: false; message: string };

interface AdminFormState {
  pending: boolean;
  error: string | null;
}

const AdminFormContext = createContext<AdminFormState | null>(null);

/** Pending/error state of the surrounding AdminForm (null outside one). */
export function useAdminFormState() {
  return useContext(AdminFormContext);
}

interface AdminFormProps extends Omit<React.FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> {
  action: (formData: FormData) => Promise<AdminSaveResult>;
  children: React.ReactNode;
}

/**
 * Admin form that submits through a Server Action WITHOUT losing what was typed when
 * the save fails: the action returns an error message (shown next to the save button)
 * instead of throwing, and the form is submitted manually so React never resets its
 * fields. Media uploads still in progress block the submission.
 */
export function AdminForm({ action, children, ...props }: AdminFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        const result = await action(formData);
        if (result.ok) {
          router.push(result.redirectTo);
        } else {
          setError(result.message);
        }
      } catch (submitError) {
        console.error("[admin] Save request failed", submitError);
        setError(
          "L'enregistrement n'a pas abouti (connexion ou serveur indisponible). Vos modifications sont conservées : réessayez."
        );
      }
    });
  };

  const state = useMemo(() => ({ pending, error }), [pending, error]);

  return (
    <AdminFormContext.Provider value={state}>
      <AdminUploadProvider>
        <form {...props} onSubmit={onSubmit}>
          {children}
        </form>
      </AdminUploadProvider>
    </AdminFormContext.Provider>
  );
}
