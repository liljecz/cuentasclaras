import { NextResponse, type NextRequest } from "next/server";
import { isAppConfigured, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

const PUBLIC_PATHS = ["/login", "/registro"];

/** Protege todas las rutas: sin cookie de sesión válida → /login. */
export async function proxy(request: NextRequest) {
  if (!isAppConfigured()) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);
  const isAuthenticated = Boolean(session);
  const pathname = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!isAuthenticated && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (isAuthenticated && isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (isAuthenticated && pathname.startsWith("/admin") && !session?.admin) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|pwa-icon|icon|apple-icon|api/health|.*\\.(?:png|svg|ico|webp|jpg)$).*)",
  ],
};
