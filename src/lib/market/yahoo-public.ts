import type { UTCTimestamp } from "lightweight-charts";
import type { BinanceSpotInterval, SpotKlineBar } from "@/lib/market/binance-public";

const YAHOO_CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";

const YAHOO_SYMBOLS: Record<string, string> = {
  XAUUSD: "XAUUSD=X",
  GOLD: "GC=F",
};

function normalizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9=^.-]/g, "").toUpperCase();
}

export function yahooSymbolFor(symbol: string): string | null {
  const normalized = normalizeSymbol(symbol);
  return YAHOO_SYMBOLS[normalized] ?? null;
}

export function isYahooChartSymbol(symbol: string): boolean {
  return yahooSymbolFor(symbol) !== null;
}

function yahooInterval(interval: BinanceSpotInterval): string {
  if (interval === "1h" || interval === "2h" || interval === "4h" || interval === "6h" || interval === "12h") {
    return "60m";
  }
  if (interval === "3m") return "5m";
  return interval;
}

function intervalSeconds(interval: BinanceSpotInterval): number {
  if (interval.endsWith("m")) return Number(interval.slice(0, -1)) * 60;
  if (interval.endsWith("h")) return Number(interval.slice(0, -1)) * 60 * 60;
  return 24 * 60 * 60;
}

function rangeFor(interval: BinanceSpotInterval, limit: number): string {
  const sec = intervalSeconds(interval);
  const days = Math.ceil((sec * limit) / 86_400);
  if (interval === "1m") return `${Math.min(Math.max(days, 1), 7)}d`;
  if (interval.endsWith("m")) return `${Math.min(Math.max(days, 5), 60)}d`;
  if (interval.endsWith("h")) return `${Math.min(Math.max(days, 30), 730)}d`;
  return "5y";
}

function parseYahooBars(raw: unknown): SpotKlineBar[] {
  const result = (raw as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | {
        timestamp?: number[];
        indicators?: {
          quote?: {
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }[];
        };
      }
    | undefined;

  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote) return [];

  const bars: SpotKlineBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    if (open == null || high == null || low == null || close == null) continue;
    bars.push({
      time: Math.floor(timestamps[i]) as UTCTimestamp,
      open,
      high,
      low,
      close,
      volume: quote.volume?.[i] ?? 0,
    });
  }
  return bars;
}

export async function fetchYahooKlines(
  symbol: string,
  interval: BinanceSpotInterval,
  limit = 500
): Promise<SpotKlineBar[]> {
  const yahooSymbol = yahooSymbolFor(symbol);
  if (!yahooSymbol) return [];
  const url = `${YAHOO_CHART_BASE}/${encodeURIComponent(yahooSymbol)}?range=${encodeURIComponent(
    rangeFor(interval, limit)
  )}&interval=${encodeURIComponent(yahooInterval(interval))}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Yahoo ${res.status}: ${text.slice(0, 200)}`);
  }
  return parseYahooBars(await res.json()).slice(-limit);
}

export async function fetchYahooKlinesBefore(
  symbol: string,
  interval: BinanceSpotInterval,
  beforeOpenTimeMs: number,
  limit = 500
): Promise<SpotKlineBar[]> {
  const yahooSymbol = yahooSymbolFor(symbol);
  if (!yahooSymbol) return [];
  const seconds = intervalSeconds(interval);
  const period2 = Math.max(0, Math.floor(beforeOpenTimeMs / 1000) - 1);
  const period1 = Math.max(0, period2 - seconds * limit * 3);
  const url = `${YAHOO_CHART_BASE}/${encodeURIComponent(yahooSymbol)}?period1=${period1}&period2=${period2}&interval=${encodeURIComponent(
    yahooInterval(interval)
  )}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Yahoo ${res.status}: ${text.slice(0, 200)}`);
  }
  return parseYahooBars(await res.json()).slice(-limit);
}

export async function fetchYahooKlinesHistory(
  symbol: string,
  interval: BinanceSpotInterval,
  monthsBack: number
): Promise<SpotKlineBar[]> {
  const limit = Math.min(5000, Math.ceil((monthsBack * 30 * 86_400) / intervalSeconds(interval)));
  const bars = await fetchYahooKlines(symbol, interval, limit);
  const cutoff = Math.floor((Date.now() - monthsBack * 30 * 86_400_000) / 1000);
  return bars.filter((bar) => Number(bar.time) >= cutoff);
}
