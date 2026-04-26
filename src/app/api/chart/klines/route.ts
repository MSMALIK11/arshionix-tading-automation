import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { AppError } from "@/lib/errors";
import {
  fetchBinanceSpotKlines,
  fetchBinanceSpotKlinesBefore,
  type BinanceSpotInterval,
} from "@/lib/market/binance-public";
import {
  fetchYahooKlines,
  fetchYahooKlinesBefore,
  isYahooChartSymbol,
} from "@/lib/market/yahoo-public";

const INTERVALS = new Set<BinanceSpotInterval>(["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d"]);

function serializeBars(bars: Awaited<ReturnType<typeof fetchBinanceSpotKlines>>) {
  return bars.map((bar) => ({
    time: Number(bar.time),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume ?? 0),
  }));
}

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");

  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol")?.trim() || "BTCUSDT";
  const intervalRaw = url.searchParams.get("interval")?.trim() || "5m";
  if (!INTERVALS.has(intervalRaw as BinanceSpotInterval)) {
    throw new AppError(400, "Unsupported interval", "INVALID_INTERVAL");
  }
  const interval = intervalRaw as BinanceSpotInterval;
  const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "800", 10);
  const limit = Math.min(1000, Math.max(50, Number.isFinite(limitRaw) ? limitRaw : 800));
  const beforeRaw = Number.parseInt(url.searchParams.get("before") ?? "", 10);
  const beforeOpenTimeMs = Number.isFinite(beforeRaw) ? beforeRaw : null;

  const yahoo = isYahooChartSymbol(symbol);
  const bars =
    beforeOpenTimeMs != null
      ? yahoo
        ? await fetchYahooKlinesBefore(symbol, interval, beforeOpenTimeMs, limit)
        : await fetchBinanceSpotKlinesBefore(symbol, interval, beforeOpenTimeMs, limit)
      : yahoo
        ? await fetchYahooKlines(symbol, interval, limit)
        : await fetchBinanceSpotKlines(symbol, interval, limit);

  return NextResponse.json({
    symbol,
    interval,
    provider: yahoo ? "yahoo" : "binance",
    candles: serializeBars(bars),
  });
});
