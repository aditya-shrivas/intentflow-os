import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  isDevAuthFallbackAllowed,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth/session-cookie";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/intent",
  "/orders",
  "/payments",
  "/inventory",
  "/suppliers",
  "/purchase-orders",
  "/customers",
  "/tickets",
  "/workflow-studio",
  "/simulator",
  "/workspace",
  "/reports",
  "/history",
  "/approvals",
  "/audit",
  "/security",
  "/integrations",
  "/performance",
  "/notifications",
  "/settings",
  "/help",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  let authenticated = false;

  if (isSupabaseConfigured()) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      authenticated = true;
    }
  }

  // Fallback to signed local session cookie ONLY in development/test environments
  if (!authenticated && isDevAuthFallbackAllowed()) {
    const localToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (verifySessionToken(localToken)) {
      authenticated = true;
    }
  }

  if (!authenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
