import NextAuth from "next-auth"
import { NextResponse } from "next/server"
import { authConfig } from "./auth.config"

const localAuth = NextAuth(authConfig).auth

const publicReadRoutes = new Set([
  "/api/movies",
  "/api/genres",
  "/api/recommendations",
  "/api/recommendations/graph",
  "/api/auth/session"
])

export default function middleware(request, event) {
  const demoMode = process.env.DEMO_MODE === "true"
  const path = request.nextUrl.pathname

  if (demoMode) {
    // Redirect the public homepage to the graph research demo.
    if (path === "/") {
      return NextResponse.redirect(
        new URL("/graph-demo", request.url)
      )
    }

    // Allow only approved read-only API requests.
    if (path.startsWith("/api/")) {
      const readOnly =
        request.method === "GET" ||
        request.method === "HEAD"

      const allowed =
        publicReadRoutes.has(path) ||
        /^\/api\/movies\/\d+(\/similar)?$/.test(path)

      if (!readOnly || !allowed) {
        return NextResponse.json(
          { error: "This public demo is read-only." },
          { status: 403 }
        )
      }

      return NextResponse.next()
    }

    // Disable account-related pages in public demo mode.
    if (
      ["/login", "/register", "/profile", "/bookmarks"]
        .some(route =>
          path === route || path.startsWith(route + "/")
        )
    ) {
      return NextResponse.redirect(
        new URL("/graph-demo", request.url)
      )
    }

    return NextResponse.next()
  }

  // Preserve authentication for the normal local application.
  if (
    path === "/profile" ||
    path.startsWith("/profile/") ||
    path === "/bookmarks" ||
    path.startsWith("/bookmarks/")
  ) {
    return localAuth(request, event)
  }

  return NextResponse.next()
}

export const config = {
  runtime: "nodejs",
  matcher: [
    "/",
    "/api/:path*",
    "/profile/:path*",
    "/bookmarks/:path*",
    "/login/:path*",
    "/register/:path*"
  ]
}