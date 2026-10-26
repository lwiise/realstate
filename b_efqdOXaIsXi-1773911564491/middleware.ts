import { NextResponse, type NextRequest } from "next/server";
import { refreshSupabaseSession } from "@/lib/supabase/middleware";

// Only the admin goes through middleware. Public pages carry their locale in the URL
// (French at /, English at /en) and are served straight from the CDN cache — they used
// to get a header, a cookie and "Vary: Cookie" on every response, which forced a full
// server render for every single visit.
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The admin is French-only: /en/admin/* -> /admin/*.
  if (pathname === "/en/admin" || pathname.startsWith("/en/admin/")) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.replace(/^\/en(?=\/|$)/, "");
    return NextResponse.redirect(url);
  }

  // Keep the Supabase Auth session fresh on every admin navigation so server
  // components see a valid session and rotated tokens are persisted to cookies.
  const { response, isAdmin } = await refreshSupabaseSession(request);

  // Only signed-in admins get past this point. The protected layout checks the session
  // too, but Next skips re-rendering a layout the browser says it already has (client-side
  // navigation), so a crafted request could read admin pages without logging in.
  // Server actions (POST + Next-Action header) are let through: every action checks the
  // session itself and answers "session expirée" without losing what was typed.
  const isLoginPage = pathname === "/admin/login" || pathname.startsWith("/admin/login/");
  const isServerAction = request.method === "POST" && request.headers.has("next-action");
  if (!isAdmin && !isLoginPage && !isServerAction) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.search = "";
    const redirect = NextResponse.redirect(loginUrl);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    redirect.headers.set("X-Robots-Tag", "noindex, nofollow");
    return redirect;
  }

  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/en/admin", "/en/admin/:path*"],
};
