"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** Minimal shell: auth gate only — no header, nav, or menus. */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  const chartsFullscreen = pathname.startsWith("/dashboard/charts");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (cancelled) return;
      if (!res.ok) {
        router.replace("/login");
        return;
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!ready) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        Loading workspace…
      </div>
    );
  }

  return (
    <div className={cn("min-h-screen", !chartsFullscreen && "bg-muted")}>
      <main
        className={cn(
          chartsFullscreen
            ? "fixed inset-0 z-0 flex flex-col overflow-hidden bg-white p-0"
            : "mx-auto max-w-7xl px-4 py-8 md:px-6"
        )}
      >
        {chartsFullscreen ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:h-full md:overflow-hidden">
            {children}
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
