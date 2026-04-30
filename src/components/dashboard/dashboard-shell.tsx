"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bot,
  ChartCandlestick,
  ChevronLeft,
  FileText,
  LayoutDashboard,
  Mail,
  Rocket,
  Settings,
  Shield,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

type MeUser = {
  id: string;
  email: string;
};

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<MeUser | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  const chartsFullscreen = pathname.startsWith("/dashboard/charts");
  const navItems: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/paper-trading", label: "Broker", icon: Shield },
    { href: "/dashboard/automation", label: "Automation", icon: Bot },
    { href: "/dashboard/strategies/new", label: "Strategy Builder", icon: Rocket },
    { href: "/dashboard/strategies", label: "Strategies", icon: ChartCandlestick },
    { href: "/dashboard/backtests", label: "Backtesting", icon: ChartCandlestick },
    { href: "/dashboard/logs", label: "Reports", icon: FileText },
    { href: "/dashboard/email-automation", label: "Email Automation", icon: Mail },
    { href: "/dashboard/settings", label: "Subscription", icon: Wallet },
  ];

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (cancelled) return;
      if (!res.ok) {
        router.replace("/login");
        return;
      }
      const data = (await res.json().catch(() => null)) as { user?: MeUser } | null;
      setMe(data?.user ?? null);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const isActive = (href: string) => {
    if (href === "/dashboard") return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const displayName = me?.email?.split("@")[0] ?? "User";
  const initials = displayName.slice(0, 1).toUpperCase();

  if (!ready) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        Loading workspace…
      </div>
    );
  }

  return (
    <div className={cn("min-h-screen", !chartsFullscreen && "bg-muted")}>
      {chartsFullscreen ? (
        <main className="fixed inset-0 z-0 flex flex-col overflow-hidden bg-white p-0">
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:h-full md:overflow-hidden">
            {children}
          </div>
        </main>
      ) : (
        <div className="flex min-h-screen w-full md:h-screen md:overflow-hidden">
          <aside
            className={cn(
              "hidden border-r bg-[#f3f4f8] transition-all duration-200 md:fixed md:left-0 md:top-0 md:z-20 md:flex md:h-screen md:flex-col",
              collapsed ? "md:w-[88px]" : "md:w-[270px]"
            )}
          >
            <div className="flex items-center justify-between border-b px-4 py-4">
              <div className="flex items-center gap-2">
                <div className="grid h-7 w-7 place-items-center rounded-full bg-[#2f55ff] text-white">
                  <Rocket className="h-4 w-4" />
                </div>
                {!collapsed ? <span className="text-2xl font-semibold text-[#1a1d4d]">Algorooms</span> : null}
              </div>
              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                className="grid h-8 w-8 place-items-center rounded-full border bg-white text-muted-foreground hover:text-foreground"
                aria-label="Toggle sidebar"
              >
                <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
              </button>
            </div>

            <nav className="flex-1 space-y-1 px-3 py-4">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center rounded-xl px-3 py-2.5 text-[22px] transition-colors",
                      collapsed ? "justify-center" : "gap-3",
                      isActive(item.href)
                        ? "bg-[#2f55ff] text-white shadow-sm"
                        : "text-[#3b3e4e] hover:bg-white/80 hover:text-[#1f2233]"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed ? <span className="text-[15px] font-medium">{item.label}</span> : null}
                  </Link>
                );
              })}
            </nav>

            <div className={cn("border-t px-4 py-4", collapsed && "px-2")}>
              <div className={cn("flex items-center", collapsed ? "justify-center" : "gap-3")}>
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-green-700 text-sm font-semibold text-white">
                  {initials}
                </div>
                {!collapsed ? (
                  <div className="min-w-0">
                    <p className="truncate text-xs text-muted-foreground">{me?.id ?? "AR000000"}</p>
                    <p className="truncate text-sm font-semibold text-[#1f2233]">{displayName}</p>
                  </div>
                ) : null}
              </div>
            </div>
          </aside>

          <main
            className={cn(
              "min-w-0 flex-1 p-4 md:h-screen md:overflow-y-auto md:p-6",
              collapsed ? "md:ml-[88px]" : "md:ml-[270px]"
            )}
          >
            <div className="mb-4 flex gap-2 overflow-x-auto md:hidden">
              {navItems.map((item) => {
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                      isActive(item.href)
                        ? "border-[#2f55ff] bg-[#2f55ff] text-white"
                        : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
            <div className="rounded-xl border bg-white p-4 md:p-6">{children}</div>
          </main>
        </div>
      )}
    </div>
  );
}
