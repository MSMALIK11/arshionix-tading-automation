import type { CandlestickData, UTCTimestamp } from "lightweight-charts";

/** OHLCV bar for charting (volume from Binance kline `v`). */
export type SpotKlineBar = CandlestickData<UTCTimestamp> & { volume: number };

/** Spot kline intervals supported by Binance combined stream + REST. */
export type BinanceSpotInterval =
  | "1m"
  | "3m"
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "2h"
  | "4h"
  | "6h"
  | "12h"
  | "1d";

const REST_BASE = "https://api.binance.com/api/v3/klines";
const MAX_KLINES_PER_REQUEST = 1000;

/** Binance spot kline interval → duration in ms (for history depth estimates). */
export function binanceIntervalDurationMs(interval: BinanceSpotInterval): number {
  const m: Record<BinanceSpotInterval, number> = {
    "1m": 60_000,
    "3m": 180_000,
    "5m": 300_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "1h": 3_600_000,
    "2h": 7_200_000,
    "4h": 14_400_000,
    "6h": 21_600_000,
    "12h": 43_200_000,
    "1d": 86_400_000,
  };
  return m[interval];
}

/** Snap wall-clock ms to Binance candle open (same alignment as kline `openTime`). */
export function alignUtcMsToBinanceIntervalOpen(ms: number, interval: BinanceSpotInterval): number {
  const dur = binanceIntervalDurationMs(interval);
  return Math.floor(ms / dur) * dur;
}

function rowToSpotBar(row: number[]): SpotKlineBar {
  return {
    time: Math.floor(row[0] / 1000) as UTCTimestamp,
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]) || 0,
  };
}
const TICKER_PRICE = "https://api.binance.com/api/v3/ticker/price";
const TICKER_24H = "https://api.binance.com/api/v3/ticker/24hr";

export type Binance24hrTicker = {
  symbol: string;
  lastPrice: number;
  priceChange: number;
  priceChangePercent: number;
};

/** Rolling 24h stats for watchlist columns (Last / Chg / Chg%). Public, no API key. */
export async function fetchBinance24hrTicker(symbol: string): Promise<Binance24hrTicker | null> {
  const sym = normalizeSpotSymbol(symbol);
  const url = `${TICKER_24H}?symbol=${encodeURIComponent(sym)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const raw = (await res.json()) as {
    symbol?: string;
    lastPrice?: string;
    priceChange?: string;
    priceChangePercent?: string;
  };
  const lastPrice = Number(raw.lastPrice ?? "NaN");
  const priceChange = Number(raw.priceChange ?? "NaN");
  const priceChangePercent = Number(raw.priceChangePercent ?? "NaN");
  if (!Number.isFinite(lastPrice)) return null;
  return {
    symbol: raw.symbol ?? sym,
    lastPrice,
    priceChange: Number.isFinite(priceChange) ? priceChange : 0,
    priceChangePercent: Number.isFinite(priceChangePercent) ? priceChangePercent : 0,
  };
}

function normalizeSpotSymbol(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** Latest trade price for a spot pair (public, no API key). */
export async function fetchBinanceSpotLastPrice(symbol: string): Promise<number> {
  const sym = normalizeSpotSymbol(symbol);
  const url = `${TICKER_PRICE}?symbol=${encodeURIComponent(sym)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Binance ${res.status}: ${t.slice(0, 200)}`);
  }
  const raw = (await res.json()) as { price?: string };
  const p = raw.price != null ? Number(raw.price) : NaN;
  if (!Number.isFinite(p) || p <= 0) throw new Error("Invalid Binance ticker response");
  return p;
}

/** Historical candles — no API key (public). Row index 5 = base-asset volume. */
export async function fetchBinanceSpotKlines(
  symbol: string,
  interval: BinanceSpotInterval,
  limit = 500
): Promise<SpotKlineBar[]> {
  const sym = normalizeSpotSymbol(symbol);
  const url = `${REST_BASE}?symbol=${encodeURIComponent(sym)}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Binance ${res.status}: ${t.slice(0, 200)}`);
  }
  const raw = (await res.json()) as number[][];
  return raw.map(rowToSpotBar);
}

/**
 * Fetch up to `limit` candles ending strictly before `beforeOpenTimeMs` (open time of oldest bar you already have).
 * Returns ascending order (Binance default). Use when lazy-loading history as the user pans left.
 */
export async function fetchBinanceSpotKlinesBefore(
  symbol: string,
  interval: BinanceSpotInterval,
  beforeOpenTimeMs: number,
  limit = MAX_KLINES_PER_REQUEST
): Promise<SpotKlineBar[]> {
  const sym = normalizeSpotSymbol(symbol);
  const endTime = Math.max(0, Math.floor(beforeOpenTimeMs) - 1);
  const url = `${REST_BASE}?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}&limit=${limit}&endTime=${endTime}`;
  const res = await fetch(url);
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Binance ${res.status}: ${t.slice(0, 200)}`);
  }
  const raw = (await res.json()) as number[][];
  return raw.map(rowToSpotBar);
}

/**
 * Paginated klines: walks backward with `endTime` until ~`monthsBack` of history or limits hit.
 * Binance allows max 1000 candles per request — multiple round-trips for long ranges.
 */
export async function fetchBinanceSpotKlinesHistory(
  symbol: string,
  interval: BinanceSpotInterval,
  options?: {
    /** Approximate calendar months (default 24 ≈ 2 years). */
    monthsBack?: number;
    /** Extra safety cap on HTTP batches (each ≤1000 bars). Default derived from interval + monthsBack. */
    maxBatches?: number;
  }
): Promise<SpotKlineBar[]> {
  const sym = normalizeSpotSymbol(symbol);
  const monthsBack = options?.monthsBack ?? 24;
  const cutoffMs = Date.now() - monthsBack * 30 * 24 * 60 * 60 * 1000;
  const cutoffSec = Math.floor(cutoffMs / 1000) as UTCTimestamp;

  const spanMs = monthsBack * 30 * 24 * 60 * 60 * 1000;
  const step = binanceIntervalDurationMs(interval);
  const approxBars = Math.ceil(spanMs / step);
  const HARD_CAP = 1400;
  const desired = Math.min(Math.ceil(approxBars / MAX_KLINES_PER_REQUEST) + 15, HARD_CAP);
  const maxBatches = Math.min(options?.maxBatches ?? desired, HARD_CAP);

  const batches: SpotKlineBar[][] = [];
  let endTime = Date.now();

  for (let i = 0; i < maxBatches; i++) {
    const url = `${REST_BASE}?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}&limit=${MAX_KLINES_PER_REQUEST}&endTime=${endTime}`;
    const res = await fetch(url);
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`Binance ${res.status}: ${t.slice(0, 200)}`);
    }
    const raw = (await res.json()) as number[][];
    if (!raw.length) break;

    const bars = raw.map(rowToSpotBar);
    batches.push(bars);

    const oldestOpenMs = bars[0].time * 1000;
    if (oldestOpenMs <= cutoffMs) break;
    endTime = oldestOpenMs - 1;
    if (bars.length < MAX_KLINES_PER_REQUEST) break;

    if (i % 15 === 14) {
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  const chronological = batches.reverse().flat();
  const seen = new Set<number>();
  const deduped: SpotKlineBar[] = [];
  for (const b of chronological) {
    if (seen.has(b.time)) continue;
    seen.add(b.time);
    deduped.push(b);
  }
  deduped.sort((a, b) => a.time - b.time);

  return deduped.filter((b) => b.time >= cutoffSec);
}

/** Single-stream WebSocket URL for live kline pushes (OHLC updates every tick; `x` = candle closed). */
export function binanceSpotKlineStreamUrl(
  symbol: string,
  interval: BinanceSpotInterval
): string {
  const sym = symbol.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  return `wss://stream.binance.com:9443/ws/${sym}@kline_${interval}`;
}

/** Parse Binance combined stream kline payload → OHLCV bar (`k.v` = volume). */
export function candleFromBinanceKlineMessage(raw: unknown): SpotKlineBar | null {
  if (!raw || typeof raw !== "object") return null;
  const msg = raw as { e?: string; k?: Record<string, unknown> };
  if (msg.e !== "kline" || !msg.k) return null;
  const k = msg.k;
  const t = k.t;
  if (typeof t !== "number") return null;
  const vol = parseFloat(String(k.v ?? k.q ?? "0")) || 0;
  return {
    time: Math.floor(t / 1000) as UTCTimestamp,
    open: parseFloat(String(k.o)),
    high: parseFloat(String(k.h)),
    low: parseFloat(String(k.l)),
    close: parseFloat(String(k.c)),
    volume: vol,
  };
}
