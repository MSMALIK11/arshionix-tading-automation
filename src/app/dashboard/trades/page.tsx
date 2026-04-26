"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Trade = {
  id: string;
  symbol: string;
  side: string;
  status: string;
  paper?: boolean;
  pnl?: number;
  entryPrice: number;
};

export default function TradesPage() {
  const [trades, setTrades] = useState<Trade[]>([]);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/trades", { credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      setTrades(j.trades ?? []);
    })();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Trades & PnL</h1>
        <p className="text-muted-foreground">Open and closed trades from execution engine and paper mode.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent trades</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2">Symbol</th>
                <th>Side</th>
                <th>Status</th>
                <th>Paper</th>
                <th>PnL</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id} className="border-b border-border/60">
                  <td className="py-2">{t.symbol}</td>
                  <td>{t.side}</td>
                  <td>{t.status}</td>
                  <td>{t.paper !== false ? "yes" : "no"}</td>
                  <td>{t.pnl != null ? t.pnl.toFixed(2) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {trades.length === 0 ? <p className="py-4 text-muted-foreground">No trades yet.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
