"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Position = {
  id: string;
  symbol: string;
  side: string;
  qty: number;
  entryPrice: number;
  openedAt?: string;
};

export default function PaperTradingPage() {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [qty, setQty] = useState("0.001");
  const [price, setPrice] = useState<number | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const refreshPositions = useCallback(async () => {
    const res = await fetch("/api/paper/orders", { credentials: "same-origin" });
    const j = await res.json().catch(() => ({}));
    setPositions(j.positions ?? []);
  }, []);

  const refreshPrice = useCallback(async () => {
    const sym = symbol.trim().replace(/\s+/g, "");
    if (sym.length < 4) return;
    const res = await fetch(`/api/market/price?symbol=${encodeURIComponent(sym)}`, {
      credentials: "same-origin",
    });
    const j = await res.json().catch(() => ({}));
    if (typeof j.price === "number") setPrice(j.price);
  }, [symbol]);

  useEffect(() => {
    void refreshPositions();
  }, [refreshPositions]);

  useEffect(() => {
    void refreshPrice();
    const t = setInterval(() => void refreshPrice(), 15_000);
    return () => clearInterval(t);
  }, [refreshPrice]);

  async function submit(side: "buy" | "sell") {
    setLoading(true);
    setMsg(null);
    try {
      const body =
        side === "buy"
          ? { symbol: symbol.trim(), side: "buy" as const, qty: Number(qty) }
          : { symbol: symbol.trim(), side: "sell" as const };

      const res = await fetch("/api/paper/orders", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(j.error ?? `Request failed (${res.status})`);
        return;
      }
      setMsg(
        side === "buy"
          ? `Bought ${Number(qty)} ${symbol.trim()} @ ~$${Number(j.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
          : `Sold @ ~$${Number(j.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
      );
      await refreshPositions();
      await refreshPrice();
    } finally {
      setLoading(false);
    }
  }

  const sym = symbol.trim().toUpperCase();
  const openForSymbol = positions.find((p) => p.symbol === sym);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Paper trading</h1>
        <p className="text-muted-foreground">
          Simulated spot buys and sells at Binance&apos;s last price. One open manual position per symbol;
          sell closes the full position. Requires paper mode in Settings.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Place order</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Symbol</label>
              <Input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Quantity (buy only)</label>
              <Input
                type="text"
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                disabled={loading}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Last price:{" "}
              {price != null
                ? `$${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 8 })}`
                : "—"}
            </p>
            {msg ? <p className="text-sm text-foreground">{msg}</p> : null}

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                disabled={loading}
                className="bg-emerald-600 text-white hover:bg-emerald-700"
                onClick={() => void submit("buy")}
              >
                Buy
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={loading || !openForSymbol}
                onClick={() => void submit("sell")}
              >
                Sell (close)
              </Button>
            </div>
            {!openForSymbol ? (
              <p className="text-xs text-muted-foreground">
                Sell is enabled when you have an open manual paper position for this symbol.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Open manual positions</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2">Symbol</th>
                  <th>Qty</th>
                  <th>Entry</th>
                  <th>Side</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.id} className="border-b border-border/60">
                    <td className="py-2 font-medium">{p.symbol}</td>
                    <td>{p.qty}</td>
                    <td>{p.entryPrice.toLocaleString(undefined, { maximumFractionDigits: 8 })}</td>
                    <td>{p.side}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {positions.length === 0 ? (
              <p className="py-4 text-muted-foreground">No open manual paper positions.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
