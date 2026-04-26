"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Me = {
  email: string;
  paperTrading: boolean;
};

export default function DashboardOverviewPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [stats, setStats] = useState<{ openTrades: number; orders: number } | null>(null);

  useEffect(() => {
    void (async () => {
      const [u, trades, orders] = await Promise.all([
        fetch("/api/auth/me", { credentials: "same-origin" }).then((r) => r.json()),
        fetch("/api/trades?status=open", { credentials: "same-origin" }).then((r) => r.json()),
        fetch("/api/orders", { credentials: "same-origin" }).then((r) => r.json()),
      ]);
      setMe(u.user);
      setStats({
        openTrades: trades.trades?.length ?? 0,
        orders: orders.orders?.length ?? 0,
      });
    })();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="text-muted-foreground">
          Signed in as {me?.email ?? "…"} · Paper trading{" "}
          <span className="font-semibold text-primary">{me?.paperTrading !== false ? "on" : "off"}</span>
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Open trades</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{stats?.openTrades ?? "—"}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Orders (recent)</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{stats?.orders ?? "—"}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Stack</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Next.js API · MongoDB · Socket.io · Delta REST
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
