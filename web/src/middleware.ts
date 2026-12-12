import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  isPreviewAllowed,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "./lib/supabase/config";

const PUBLIC_PATHS = ["/login", "/auth/callback", "/api/health"];
const EXACT_PUBLIC_PATHS = new Set([
  "/parent",
  "/api/parent",
  "/api/whatsapp/webhook",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon",
  "/apple-icon",
]);

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    EXACT_PUBLIC_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }

  // Fail closed in production if Supabase or service role is misconfigured
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
    if (!isPreviewAllowed()) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "Service configuration unavailable" },
          { status: 503 }
        );
      }
      return new NextResponse("Service configuration unavailable", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>
        ) {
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

  if (!user) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const familyId =
    typeof appMeta.family_id === "string" ? appMeta.family_id.trim() : "";

  if (!familyId) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Caregiver family access required" },
        { status: 403 }
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("error", "unauthorized");
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
