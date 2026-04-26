"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";

type Strategy = {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  updatedAt: string;
  definition?: {
    symbol?: string;
    timeframe?: string;
    engine?: string;
    moduleId?: string;
  };
  source?: {
    kind?: "json" | "pine" | "typescript";
    status?: "executable" | "draft" | "needs_review";
    validationErrors?: string[];
  };
};

export default function StrategiesPage() {
  const [list, setList] = useState<Strategy[]>([]);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/strategies", { credentials: "same-origin" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(j.error ?? "Failed to load");
      return;
    }
    setList(j.strategies ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Strategies</h1>
          <p className="text-muted-foreground">
            Upload strategy code/config, backtest executable strategies, and prepare drafts for deployment.
          </p>
        </div>
        <Link href="/dashboard/strategies/new">
          <Button>New strategy</Button>
        </Link>
      </div>
      {err ? <p className="text-red-400">{err}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((s) => (
          <Card key={s.id}>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-base">{s.name}</CardTitle>
              <span className="text-xs text-muted-foreground">
                {s.source?.status === "needs_review" ? "needs review" : s.isActive ? "active" : "paused"}
              </span>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-xs text-muted-foreground">
              {s.description ? <p>{s.description}</p> : null}
              <div className="flex flex-wrap gap-2">
                <span className="rounded bg-muted px-2 py-1">{s.source?.kind ?? "legacy"}</span>
                <span className="rounded bg-muted px-2 py-1">{s.definition?.engine ?? "rules"}</span>
                <span className="rounded bg-muted px-2 py-1">
                  {s.definition?.symbol ?? "symbol"} · {s.definition?.timeframe ?? "timeframe"}
                </span>
              </div>
              {s.source?.validationErrors?.[0] ? (
                <p className="text-amber-400">{s.source.validationErrors[0]}</p>
              ) : null}
              <p>Updated {new Date(s.updatedAt).toLocaleString()}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {list.length === 0 && !err ? (
        <p className="text-muted-foreground">
          No strategies yet. Open Strategy Studio to{" "}
          <Link href="/dashboard/strategies/new" className="font-medium text-primary underline">
            upload your first strategy
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
