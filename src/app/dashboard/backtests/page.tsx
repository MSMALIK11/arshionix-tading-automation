"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type StrategyOption = {
  id: string;
  name: string;
  source?: { status?: string; kind?: string };
  definition?: { symbol?: string; timeframe?: string; engine?: string };
};

type TradeLog = {
  entryIdx: number;
  exitIdx: number;
  entryTime: number;
  exitTime: number;
  side: "long" | "short";
  entry: number;
  exit: number;
  qty: number;
  sl: number;
  tp: number;
  pnl: number;
  pnlPct: number;
  durationBars: number;
  reason: "tp" | "sl" | "eos";
};

type BacktestResult = {
  winRate: number;
  profitFactor: number;
  maxDrawdownPct: number;
  totalReturnPct: number;
  trades: number;
  equityCurve: { t: number; equity: number }[];
  tradeLogs: TradeLog[];
};

function buildDemoCandles(n = 200) {
  let px = 50000;
  const now = Math.floor(Date.now() / 1000);
  const candles = [];
  for (let i = n; i >= 0; i--) {
    const o = px;
    px *= 1 + (Math.random() - 0.5) * 0.015;
    const h = Math.max(o, px) * 1.002;
    const l = Math.min(o, px) * 0.998;
    const c = px;
    candles.push({ t: now - i * 3600, o, h, l, c, v: 1000 });
  }
  return candles;
}

export default function BacktestsPage() {
  const candles = useMemo(() => buildDemoCandles(), []);
  const [strategies, setStrategies] = useState<StrategyOption[]>([]);
  const [strategyId, setStrategyId] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/strategies", { credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      const loaded = (j.strategies ?? []) as StrategyOption[];
      setStrategies(loaded);
      const first = loaded.find((s) => s.source?.status !== "needs_review")?.id ?? loaded[0]?.id;
      if (first) setStrategyId(first);
    })();
  }, []);

  async function run() {
    if (!strategyId) {
      setError("Create a strategy first.");
      return;
    }
    setLoading(true);
    setError(null);
    const res = await fetch("/api/backtests", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        strategyId,
        candles,
        commissionPct: 0.0005,
        slippagePct: 0.0002,
        initialEquity: 10000,
        riskPerTradePct: 0.01,
      }),
    });
    const j = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(j.error ?? "Backtest failed");
      return;
    }
    setResult(j.backtest?.result as BacktestResult);
  }

  function exportReport() {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backtest-${strategyId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectedStrategy = strategies.find((s) => s.id === strategyId);
  const blocked = selectedStrategy?.source?.status === "needs_review";
  const curve = result?.equityCurve ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Backtests</h1>
        <p className="text-muted-foreground">
          Run saved executable strategies, inspect the report, and export the trade data.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Run backtest</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="strategy" className="text-sm font-medium">
              Strategy
            </label>
            <select
              id="strategy"
              value={strategyId}
              onChange={(e) => setStrategyId(e.target.value)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.source?.status === "needs_review" ? "(needs review)" : ""}
                </option>
              ))}
            </select>
            {selectedStrategy ? (
              <p className="text-xs text-muted-foreground">
                {selectedStrategy.source?.kind ?? "legacy"} · {selectedStrategy.definition?.engine ?? "rules"} ·{" "}
                {selectedStrategy.definition?.symbol ?? "symbol"} · {selectedStrategy.definition?.timeframe ?? "timeframe"}
              </p>
            ) : null}
            {blocked ? (
              <p className="text-xs text-amber-400">
                This upload is saved as source only. Translate or validate it before running a backtest.
              </p>
            ) : null}
          </div>
          <Button type="button" onClick={() => void run()} disabled={loading || blocked}>
            {loading ? "Running…" : "Run demo backtest"}
          </Button>
          {error ? <p className="text-sm text-red-400">{error}</p> : null}
        </CardContent>
      </Card>
      {result ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Report metrics</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 text-sm">
              <span className="text-muted-foreground">Win rate</span>
              <span>{(result.winRate * 100).toFixed(1)}%</span>
              <span className="text-muted-foreground">Profit factor</span>
              <span>{Number(result.profitFactor).toFixed(2)}</span>
              <span className="text-muted-foreground">Max DD</span>
              <span>{result.maxDrawdownPct.toFixed(2)}%</span>
              <span className="text-muted-foreground">Return</span>
              <span>{result.totalReturnPct.toFixed(2)}%</span>
              <span className="text-muted-foreground">Trades</span>
              <span>{result.trades}</span>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Export</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm text-muted-foreground">
              <p>Download the full report JSON, including equity curve and trade logs.</p>
              <Button type="button" variant="outline" onClick={exportReport}>
                Export report
              </Button>
            </CardContent>
          </Card>
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Equity curve</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={curve}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="t" tickFormatter={(v) => new Date(v * 1000).toLocaleDateString()} />
                  <YAxis domain={["auto", "auto"]} />
                  <Tooltip
                    formatter={(v) => [
                      typeof v === "number" ? v.toFixed(2) : String(v ?? ""),
                      "equity",
                    ]}
                    labelFormatter={(v) => new Date(Number(v) * 1000).toLocaleString()}
                  />
                  <Line type="monotone" dataKey="equity" stroke="hsl(var(--accent))" dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Trades</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4">Side</th>
                    <th className="py-2 pr-4">Entry</th>
                    <th className="py-2 pr-4">Exit</th>
                    <th className="py-2 pr-4">P&L</th>
                    <th className="py-2 pr-4">P&L %</th>
                    <th className="py-2 pr-4">Reason</th>
                    <th className="py-2 pr-4">Bars</th>
                  </tr>
                </thead>
                <tbody>
                  {result.tradeLogs.slice(0, 25).map((trade, idx) => (
                    <tr key={`${trade.entryIdx}-${trade.exitIdx}-${idx}`} className="border-t border-border">
                      <td className="py-2 pr-4">{trade.side}</td>
                      <td className="py-2 pr-4">{trade.entry.toFixed(2)}</td>
                      <td className="py-2 pr-4">{trade.exit.toFixed(2)}</td>
                      <td className="py-2 pr-4">{trade.pnl.toFixed(2)}</td>
                      <td className="py-2 pr-4">{trade.pnlPct.toFixed(2)}%</td>
                      <td className="py-2 pr-4">{trade.reason}</td>
                      <td className="py-2 pr-4">{trade.durationBars}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.tradeLogs.length > 25 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  Showing first 25 trades. Export the report for the full list.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
