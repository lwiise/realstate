import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, isSupabaseAuthConfigured } from "@/lib/supabase/server";

// Admin authentication is backed by Supabase Auth. Any user that can authenticate with
// Supabase (i.e. a user you created in the Supabase dashboard) is treated as an admin —
// keep "Allow new users to sign up" OFF in Supabase so no one can self-register.

export interface AdminUser {
  id: string;
  name: string;
  email: string;
}

function resolveDisplayName(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}) {
  const metadata = user.user_metadata ?? {};
  const fullName = typeof metadata.full_name === "string" ? metadata.full_name : "";
  const name = typeof metadata.name === "string" ? metadata.name : "";
  return fullName || name || user.email || "Admin";
}

// Optional extra lock: when ADMIN_EMAILS is set (comma-separated), only those Supabase
// users may use the admin, even if public sign-ups get enabled by mistake.
function isAllowedAdminEmail(email?: string | null) {
  const allowList = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return allowList.length === 0 || allowList.includes((email ?? "").toLowerCase());
}

// Returns the signed-in admin, or null when there is no valid Supabase session.
// getClaims() verifies the access token's signature (it does not trust the cookie
// blindly): locally with the project's signing keys when they are asymmetric, otherwise
// by asking Supabase Auth — so this is safe for route protection and usually saves a
// network round trip per admin request. Memoized per render (layout + page share it).
export const getCurrentAdminUser = cache(async (): Promise<AdminUser | null> => {
  if (!isSupabaseAuthConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub || !isAllowedAdminEmail(claims.email)) {
    return null;
  }

  return {
    id: claims.sub,
    name: resolveDisplayName({ email: claims.email, user_metadata: claims.user_metadata ?? null }),
    email: claims.email ?? "",
  };
});

// Guards a protected admin route/server action: redirects to the login page when there
// is no authenticated admin, otherwise returns the user.
export async function requireAdminUser(): Promise<AdminUser> {
  const user = await getCurrentAdminUser();
  if (!user) {
    redirect("/admin/login");
  }
  return user;
}

// Backs the login page's "is the admin area usable?" message. With Supabase Auth the
// only failure mode we can detect cheaply up front is missing configuration.
export function getAdminAuthStatus() {
  if (!isSupabaseAuthConfigured()) {
    return {
      available: false,
      message:
        "La connexion admin n’est pas encore configurée. Renseignez NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY, puis redéployez.",
    };
  }

  return { available: true, message: "" };
}
