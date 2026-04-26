import type {
  IChartApi,
  ISeriesApi,
  SeriesMarker,
  UTCTimestamp,
} from "lightweight-charts";

export type BacktestChartTrade = {
  entryTime: number;
  exitTime: number;
  side: "long" | "short";
  entry: number;
  exit: number;
  sl: number;
  tp: number;
  pnl: number;
  pnlPct: number;
  reason: "tp" | "sl" | "eos";
};

export type BacktestChartOverlay = {
  trades: BacktestChartTrade[];
  showMarkers: boolean;
  showRiskReward: boolean;
};

const GREEN = "#089981";
const RED = "#f23645";

function tradeTime(t: number): UTCTimestamp {
  return Math.floor(t) as UTCTimestamp;
}

function formatPnl(trade: BacktestChartTrade): string {
  const sign = trade.pnl >= 0 ? "+" : "";
  return `${trade.reason.toUpperCase()} ${sign}${trade.pnl.toFixed(2)}`;
}

export function backtestTradesToSeriesMarkers(
  trades: BacktestChartTrade[]
): SeriesMarker<UTCTimestamp>[] {
  const markers: SeriesMarker<UTCTimestamp>[] = [];

  for (let idx = 0; idx < trades.length; idx++) {
    const trade = trades[idx];
    markers.push({
      id: `bt-${idx}-entry`,
      time: tradeTime(trade.entryTime),
      position: trade.side === "long" ? "belowBar" : "aboveBar",
      shape: trade.side === "long" ? "arrowUp" : "arrowDown",
      color: trade.side === "long" ? GREEN : RED,
      text: trade.side === "long" ? "Long" : "Short",
    });

    markers.push({
      id: `bt-${idx}-exit`,
      time: tradeTime(trade.exitTime),
      position: trade.side === "long" ? "aboveBar" : "belowBar",
      shape: trade.side === "long" ? "arrowDown" : "arrowUp",
      color: trade.pnl >= 0 ? GREEN : RED,
      text: formatPnl(trade),
    });
  }

  return markers.sort((a, b) => Number(a.time) - Number(b.time));
}

export function paintBacktestOverlay(
  canvas: HTMLCanvasElement,
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  overlay: BacktestChartOverlay | null
): void {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const rect = canvas.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  if (w < 1 || h < 1) return;

  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  void chart;
  void series;
  void overlay;
}
