import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase Auth session during a middleware pass (Supabase's documented
// pattern). Access tokens are short-lived; getClaims() rotates them when needed. The
// refreshed cookies are written both onto the request seen by server components (so they
// don't refresh again) and onto the response sent to the browser.
export async function refreshSupabaseSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Auth not configured (e.g. local dev without Supabase) — nothing to refresh.
  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // IMPORTANT: do not run code between createServerClient and getClaims() — it must be
  // the first auth call so token rotation happens before anything reads the session.
  await supabase.auth.getClaims();
  return response;
}
