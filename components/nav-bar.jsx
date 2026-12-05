"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useSession, signOut } from "next-auth/react"
import {
  Menu,
  X,
  Film,
  Home,
  User,
  LogOut,
  LogIn,
  Bookmark,
  Network
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === "true"

export function NavBar() {
  const [isOpen, setIsOpen] = useState(false)
  const pathname = usePathname()
  const { data: session } = useSession()

  const routes = [
    { name: "Home", path: "/", icon: Home },
    {
      name: "All Movies",
      path: "/recommendations",
      icon: Film
    },
    {
      name: "Graph Recommendations",
      path: "/graph-demo",
      icon: Network
    },
    ...(!DEMO_MODE
      ? [
          {
            name: "Bookmarks",
            path: "/bookmarks",
            icon: Bookmark
          },
          {
            name: "Profile",
            path: "/profile",
            icon: User
          }
        ]
      : [])
  ]

  async function handleSignOut() {
    await signOut({ callbackUrl: "/" })
  }

  function accountControls() {
    if (DEMO_MODE) {
      return (
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          Public research demo
        </span>
      )
    }

    if (session) {
      return (
        <>
          <span className="text-sm text-muted-foreground">
            {session.user?.name}
          </span>

          <Button
            variant="outline"
            size="sm"
            onClick={handleSignOut}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Button>
        </>
      )
    }

    return (
      <>
        <Link href="/register">
          <Button variant="ghost" size="sm">
            Sign up
          </Button>
        </Link>

        <Link href="/login">
          <Button size="sm">
            <LogIn className="mr-2 h-4 w-4" />
            Sign in
          </Button>
        </Link>
      </>
    )
  }

  return (
    <nav className="sticky top-0 z-40 w-full border-b bg-card/95 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between">

          <Link
            href="/"
            className="flex items-center gap-2"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Film className="h-5 w-5" />
            </div>

            <span className="text-lg font-semibold">
              CineLink
            </span>
          </Link>

          <div className="hidden items-center gap-1 lg:flex">
            {routes.map(route => (
              <Link
                key={route.path}
                href={route.path}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
                  pathname === route.path
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                <route.icon className="h-4 w-4" />
                {route.name}
              </Link>
            ))}
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            {accountControls()}
          </div>

          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Main menu"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? <X /> : <Menu />}
          </Button>
        </div>

        {isOpen && (
          <div className="space-y-2 border-t py-4 lg:hidden">
            {routes.map(route => (
              <Link
                key={route.path}
                href={route.path}
                onClick={() => setIsOpen(false)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-3 text-sm",
                  pathname === route.path
                    ? "bg-primary/10 text-primary"
                    : "hover:bg-muted"
                )}
              >
                <route.icon className="h-4 w-4" />
                {route.name}
              </Link>
            ))}

            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              {accountControls()}
            </div>
          </div>
        )}
      </div>
    </nav>
  )
}