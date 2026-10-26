import { AdminShell } from "@/components/admin/admin-shell";
import { getSiteSettings } from "@/lib/admin-cms";
import { requireAdminUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // A database hiccup must not take the whole admin down with it (this layout is outside
  // the admin error boundary): fall back to a default name.
  const [user, siteSettings] = await Promise.all([requireAdminUser(), getSiteSettings().catch(() => null)]);

  return (
    <AdminShell siteName={siteSettings?.siteName || "MDK IMMOBILIER"} userName={user.name}>
      {children}
    </AdminShell>
  );
}
