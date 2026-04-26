import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import {
  fetchBinanceSpotKlinesHistory,
  type BinanceSpotInterval,
} from "@/lib/market/binance-public";
import { fetchYahooKlinesHistory, isYahooChartSymbol } from "@/lib/market/yahoo-public";
import { AppError } from "@/lib/errors";

const INTERVALS = new Set<BinanceSpotInterval>([
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "4h",
  "6h",
  "12h",
  "1d",
]);

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");

  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol")?.trim() || "BTCUSDT";
  const intervalRaw = url.searchParams.get("interval")?.trim() || "5m";
  if (!INTERVALS.has(intervalRaw as BinanceSpotInterval)) {
    throw new AppError(400, "Unsupported interval", "INVALID_INTERVAL");
  }

  const monthsRaw = Number.parseInt(url.searchParams.get("monthsBack") ?? "6", 10);
  const monthsBack = Math.min(24, Math.max(1, Number.isFinite(monthsRaw) ? monthsRaw : 6));

  const interval = intervalRaw as BinanceSpotInterval;
  const candles = isYahooChartSymbol(symbol)
    ? await fetchYahooKlinesHistory(symbol, interval, monthsBack)
    : await fetchBinanceSpotKlinesHistory(symbol, interval, {
        monthsBack,
      });

  return NextResponse.json({
    symbol,
    interval: intervalRaw,
    monthsBack,
    candles: candles.map((bar) => ({
      t: Number(bar.time),
      o: Number(bar.open),
      h: Number(bar.high),
      l: Number(bar.low),
      c: Number(bar.close),
      v: bar.volume,
    })),
  });
});
