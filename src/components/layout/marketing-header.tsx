import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Top bar for public pages — Algorooms-style: logo mark, nav, auth CTAs. */
export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/90 shadow-nav backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/" className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-sm"
            aria-hidden
          >
            AR
          </span>
          <div className="flex flex-col leading-tight">
            <span className="text-base font-semibold tracking-tight text-foreground">
              Algo Rooms
            </span>
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
              Trading workspace
            </span>
          </div>
        </Link>

        <nav
          className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex"
          aria-label="Main"
        >
          <Link href="/#features" className="transition-colors hover:text-foreground">
            Features
          </Link>
          <Link href="/dashboard/charts" className="transition-colors hover:text-foreground">
            Charts
          </Link>
          <Link href="/login" className="transition-colors hover:text-foreground">
            Workspace
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link href="/login">
            <Button variant="ghost" size="sm" className="text-muted-foreground">
              Sign in
            </Button>
          </Link>
          <Link href="/register">
            <Button size="sm">Get started</Button>
          </Link>
        </div>
      </div>
    </header>
  );
}
