"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type LogRow = {
  id: string;
  level: string;
  source: string;
  message: string;
  createdAt: string;
};

export default function LogsPage() {
  const [logs, setLogs] = useState<LogRow[]>([]);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/logs?limit=80", { credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      setLogs(j.logs ?? []);
    })();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Logs</h1>
        <p className="text-muted-foreground">Persisted AppLog entries (TTL/cleanup recommended in production).</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent</CardTitle>
        </CardHeader>
        <CardContent className="font-mono text-xs">
          <div className="flex flex-col gap-2">
            {logs.map((l) => (
              <div key={l.id} className="rounded-lg border border-border bg-muted/80 px-3 py-2">
                <span className="text-muted-foreground">{new Date(l.createdAt).toISOString()}</span>{" "}
                <span className="font-semibold text-primary">{l.level}</span> <span>{l.source}</span>
                <div className="mt-1 text-foreground">{l.message}</div>
              </div>
            ))}
          </div>
          {logs.length === 0 ? <p className="text-muted-foreground">No logs.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
