// Optional extra lock: when ADMIN_EMAILS is set (comma-separated), only those Supabase
// users may use the admin, even if public sign-ups get enabled by mistake.
// Shared by the middleware gate and the server-side checks in lib/auth.ts.
export function isAllowedAdminEmail(email?: string | null) {
  const allowList = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return allowList.length === 0 || allowList.includes((email ?? "").toLowerCase());
}
