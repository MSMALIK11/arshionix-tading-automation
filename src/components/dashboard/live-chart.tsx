"use client";

import { nanoid } from "nanoid";
import {
  Braces,
  ChartNoAxesCombined,
  Minus,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Square,
  StepForward,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  binanceIntervalDurationMs,
  binanceSpotKlineStreamUrl,
  candleFromBinanceKlineMessage,
  type BinanceSpotInterval,
  type SpotKlineBar,
} from "@/lib/market/binance-public";
import { candlesticksToEmaLine } from "@/lib/chart/ema";
import {
  backtestTradesToSeriesMarkers,
  paintBacktestOverlay,
  type BacktestChartOverlay,
} from "@/lib/chart/backtest-chart-overlays";
import { paperTradesToSeriesMarkers, type PaperTradeChartRow } from "@/lib/chart/paper-trade-markers";
import {
  chartPointFromClient,
  paintChartDrawings,
  type ChartDrawing,
  type ChartDrawingDraft,
  type DrawingToolMode,
} from "@/lib/chart/chart-drawings-canvas";
import { formatWatchlistLabel } from "@/lib/constants/chart-watchlist";
import { cn } from "@/lib/utils";

const INTERVALS: BinanceSpotInterval[] = ["1m", "5m", "15m", "1h", "4h", "1d"];
const REPLAY_SPEEDS = [0.5, 1, 2, 5] as const;
const DRAWING_TOOLS: {
  id: DrawingToolMode;
  label: string;
  Icon: typeof MousePointer2;
}[] = [
  { id: "pan", label: "Select / Pan", Icon: MousePointer2 },
  { id: "trendline", label: "Trendline", Icon: TrendingUp },
  { id: "fibonacci", label: "Fibonacci", Icon: ChartNoAxesCombined },
  { id: "support-resistance", label: "Support / Resistance", Icon: Minus },
  { id: "rectangle", label: "Demand / Supply Zone", Icon: Square },
];

/** Recent bars on first paint; older data loads when user pans left (see `subscribeVisibleLogicalRangeChange`). */
const INITIAL_KLINES = 800;
/** When fewer than this many bars sit to the left of the viewport, fetch another page. */
const BARS_BEFORE_LOAD_MORE = 55;
const LAZY_HISTORY_MONTHS_MAX = 24;
const LOAD_OLDER_DEBOUNCE_MS = 200;

type DrawingEditHandle = "body" | "start" | "end" | "corner-start-end" | "corner-end-start";
type DrawingHit = { drawing: ChartDrawing; handle: DrawingEditHandle };

function clampDrawingLineWidth(value: unknown): number {
  const width = Number(value);
  return Number.isFinite(width) ? Math.max(1, Math.min(10, width)) : 2;
}

function defaultDrawingSettings(kind: DrawingToolMode): ChartDrawing["settings"] {
  if (kind === "pan") return undefined;
  if (kind === "rectangle") {
    return { color: "#2962ff", fillColor: "#2962ff", lineWidth: 3 };
  }
  if (kind === "support-resistance") {
    return { color: "#f59e0b", lineWidth: 2 };
  }
  if (kind === "fibonacci") {
    return { color: "#7c3aed", lineWidth: 1.5 };
  }
  return { color: "#2962ff", lineWidth: 2 };
}

function normalizeChartSymbol(s: string): string {
  return s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function supportsBinanceLiveStream(symbol: string): boolean {
  return normalizeChartSymbol(symbol).endsWith("USDT");
}

async function fetchChartKlines(
  symbol: string,
  interval: BinanceSpotInterval,
  limit: number
): Promise<SpotKlineBar[]> {
  const res = await fetch(
    `/api/chart/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${encodeURIComponent(String(limit))}`,
    { credentials: "same-origin" }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "Candles failed");
  return ((json.candles ?? []) as Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
  }>).map((bar) => ({
    time: bar.time as SpotKlineBar["time"],
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume ?? 0,
  }));
}

async function fetchChartKlinesBefore(
  symbol: string,
  interval: BinanceSpotInterval,
  beforeOpenTimeMs: number,
  limit: number
): Promise<SpotKlineBar[]> {
  const res = await fetch(
    `/api/chart/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${encodeURIComponent(
      String(limit)
    )}&before=${encodeURIComponent(String(beforeOpenTimeMs))}`,
    { credentials: "same-origin" }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "Older candles failed");
  return ((json.candles ?? []) as Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
  }>).map((bar) => ({
    time: bar.time as SpotKlineBar["time"],
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume ?? 0,
  }));
}

function mergeBarsByTime(older: SpotKlineBar[], newer: SpotKlineBar[]): SpotKlineBar[] {
  const m = new Map<number, SpotKlineBar>();
  for (const x of older) m.set(x.time, x);
  for (const x of newer) m.set(x.time, x);
  return Array.from(m.values()).sort((a, b) => a.time - b.time);
}

/** Light terminal palette (TradingView-style) */
const TV = {
  bg: "#ffffff",
  border: "#e0e3eb",
  grid: "#e9edf2",
  text: "#434651",
  up: "#089981",
  down: "#f23645",
  upWick: "#089981",
  downWick: "#f23645",
  ema: "#2962ff",
  volUp: "rgba(8, 153, 129, 0.38)",
  volDown: "rgba(242, 54, 69, 0.38)",
} as const;

type Props = {
  symbol: string;
  defaultInterval?: BinanceSpotInterval;
  backtestOverlay?: BacktestChartOverlay | null;
  onHistoryChange?: (bars: SpotKlineBar[], interval: BinanceSpotInterval) => void;
  onIntervalChange?: (interval: BinanceSpotInterval) => void;
  appliedStudies?: AppliedChartStudy[];
  onOpenIndicators?: () => void;
  onToggleStudy?: (id: string, visible: boolean) => void;
  onOpenStudySettings?: (id: string) => void;
  onOpenStudyCode?: (id: string) => void;
  onRemoveStudy?: (id: string) => void;
};

export type AppliedChartStudy = {
  id: string;
  label: string;
  kind: "indicator" | "strategy";
  visible: boolean;
  settings?: {
    emaPeriod?: number;
  };
};

function priceScaleFormatter(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + "M";
  if (n >= 1_000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n.toFixed(4);
}

function formatCountdown(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Live spot OHLCV — light TradingView-style chrome, volume + EMA, kinetic pan/zoom. */
export function LiveChart({
  symbol,
  defaultInterval = "15m",
  backtestOverlay = null,
  onHistoryChange,
  onIntervalChange,
  appliedStudies,
  onOpenIndicators,
  onToggleStudy,
  onOpenStudySettings,
  onOpenStudyCode,
  onRemoveStudy,
}: Props) {
  const chartAreaRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const emaSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const paperMarkersRef = useRef<ISeriesMarkersPluginApi<UTCTimestamp> | null>(null);
  const backtestMarkersRef = useRef<ISeriesMarkersPluginApi<UTCTimestamp> | null>(null);
  const entryPriceLineRef = useRef<IPriceLine | null>(null);
  const markPriceLineRef = useRef<IPriceLine | null>(null);
  const candleCloseLineRef = useRef<IPriceLine | null>(null);
  const manualPaperPositionRef = useRef<{ entryPrice: number; qty: number } | null>(null);
  const syncPaperPriceLinesRef = useRef<(() => void) | null>(null);
  const liveMarkPriceSetterRef = useRef<(price: number) => void>(() => {});
  const drawingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const backtestCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const repaintDrawingsRef = useRef<(() => void) | null>(null);
  const repaintBacktestOverlayRef = useRef<(() => void) | null>(null);
  const drawingsRef = useRef<ChartDrawing[]>([]);
  const drawingDraftRef = useRef<ChartDrawingDraft | null>(null);
  const backtestOverlayRef = useRef<BacktestChartOverlay | null>(backtestOverlay);
  const onHistoryChangeRef = useRef<Props["onHistoryChange"]>(onHistoryChange);
  const onIntervalChangeRef = useRef<Props["onIntervalChange"]>(onIntervalChange);
  const drawingToolRef = useRef<DrawingToolMode>("pan");
  const selectedDrawingIdRef = useRef<string | null>(null);
  const drawingDragRef = useRef<{ pointerId: number } | null>(null);
  const drawingEditDragRef = useRef<{
    pointerId: number;
    drawingId: string;
    handle: DrawingEditHandle;
    last: { time: UTCTimestamp; price: number };
  } | null>(null);
  const historyRef = useRef<SpotKlineBar[]>([]);
  const replayActiveRef = useRef(false);
  const replayIndexRef = useRef(0);
  const replayPickingRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const applyEmaRef = useRef<() => void>(() => {});
  const applyVolumeRef = useRef<() => void>(() => {});
  const emaEnabledRef = useRef(true);
  const emaPeriodRef = useRef(20);
  const showVolumeRef = useRef(true);

  const [chartInterval, setChartInterval] = useState<BinanceSpotInterval>(defaultInterval);
  const [emaEnabled, setEmaEnabled] = useState(true);
  const [emaPeriod, setEmaPeriod] = useState(20);
  const [showVolume, setShowVolume] = useState(true);
  const [showPaperMarkers, setShowPaperMarkers] = useState(true);
  const [manualPaperPosition, setManualPaperPosition] = useState<{
    entryPrice: number;
    qty: number;
  } | null>(null);
  const [paperQty, setPaperQty] = useState("0.001");
  const [paperBusy, setPaperBusy] = useState(false);
  const [paperHint, setPaperHint] = useState<string | null>(null);
  const [liveMarkPrice, setLiveMarkPrice] = useState<number | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drawingTool, setDrawingTool] = useState<DrawingToolMode>("pan");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [drawingSettingsOpen, setDrawingSettingsOpen] = useState(false);
  const [replayActive, setReplayActive] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(1);
  const [replayPicking, setReplayPicking] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());

  const emaPeriodClamped = Math.min(500, Math.max(2, Math.floor(emaPeriod) || 20));
  emaEnabledRef.current = emaEnabled;
  emaPeriodRef.current = emaPeriodClamped;
  showVolumeRef.current = showVolume;
  backtestOverlayRef.current = backtestOverlay;
  onHistoryChangeRef.current = onHistoryChange;
  onIntervalChangeRef.current = onIntervalChange;
  selectedDrawingIdRef.current = selectedDrawingId;
  replayActiveRef.current = replayActive;
  replayIndexRef.current = replayIndex;
  replayPickingRef.current = replayPicking;

  function renderedBars(): SpotKlineBar[] {
    if (!replayActiveRef.current) return historyRef.current;
    return historyRef.current.slice(0, Math.min(historyRef.current.length, replayIndexRef.current + 1));
  }

  function removePaperPriceLinesFromSeries() {
    const s = seriesRef.current;
    const el = entryPriceLineRef.current;
    const ml = markPriceLineRef.current;
    if (s && el) s.removePriceLine(el);
    if (s && ml) s.removePriceLine(ml);
    entryPriceLineRef.current = null;
    markPriceLineRef.current = null;
  }

  const paperUnrealized =
    manualPaperPosition && liveMarkPrice != null
      ? (liveMarkPrice - manualPaperPosition.entryPrice) * manualPaperPosition.qty
      : null;

  useEffect(() => {
    manualPaperPositionRef.current = manualPaperPosition;
  }, [manualPaperPosition]);

  useEffect(() => {
    liveMarkPriceSetterRef.current = setLiveMarkPrice;
  }, [setLiveMarkPrice]);

  useEffect(() => {
    drawingToolRef.current = drawingTool;
    chartRef.current?.applyOptions({
      handleScroll: {
        mouseWheel: drawingTool === "pan",
        pressedMouseMove: drawingTool === "pan",
        horzTouchDrag: drawingTool === "pan",
        vertTouchDrag: drawingTool === "pan",
      },
      handleScale: {
        mouseWheel: drawingTool === "pan",
        pinch: drawingTool === "pan",
        axisPressedMouseMove: { time: drawingTool === "pan", price: drawingTool === "pan" },
        axisDoubleClickReset: { time: true, price: true },
      },
    });
  }, [drawingTool]);

  useEffect(() => {
    drawingsRef.current = drawings;
    repaintDrawingsRef.current?.();
  }, [drawings]);

  useEffect(() => {
    selectedDrawingIdRef.current = selectedDrawingId;
    repaintDrawingsRef.current?.();
  }, [selectedDrawingId]);

  useEffect(() => {
    const overlay = backtestOverlayRef.current;
    const markers = overlay?.showMarkers ? backtestTradesToSeriesMarkers(overlay.trades) : [];
    backtestMarkersRef.current?.setMarkers(markers);
    repaintBacktestOverlayRef.current?.();
  }, [backtestOverlay]);

  useEffect(() => {
    onIntervalChangeRef.current?.(chartInterval);
  }, [chartInterval]);

  useEffect(() => {
    if (!appliedStudies) return;
    const emaStudy = appliedStudies.find((study) => study.id === "ema20");
    const volumeStudy = appliedStudies.find((study) => study.id === "volume");
    setEmaEnabled(Boolean(emaStudy?.visible));
    if (emaStudy?.settings?.emaPeriod) setEmaPeriod(emaStudy.settings.emaPeriod);
    setShowVolume(Boolean(volumeStudy?.visible));
  }, [appliedStudies]);

  useEffect(() => {
    setDrawings([]);
    drawingDraftRef.current = null;
    drawingDragRef.current = null;
  }, [symbol, chartInterval]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawingTool("pan");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const refreshManualPaperPositions = useCallback(async () => {
    try {
      const res = await fetch("/api/paper/orders", { credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      const sym = normalizeChartSymbol(symbol);
      const list = (j.positions ?? []) as {
        symbol: string;
        entryPrice: number;
        qty: number;
      }[];
      const p = list.find((x) => normalizeChartSymbol(x.symbol) === sym);
      setManualPaperPosition(p ? { entryPrice: p.entryPrice, qty: p.qty } : null);
    } catch {
      setManualPaperPosition(null);
    }
  }, [symbol]);

  const refreshPaperMarkersOnly = useCallback(async () => {
    if (!showPaperMarkers) return;
    try {
      const res = await fetch(
        `/api/trades?symbol=${encodeURIComponent(symbol)}&limit=500`,
        { credentials: "same-origin" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { trades: PaperTradeChartRow[] };
      const markers = paperTradesToSeriesMarkers(data.trades ?? [], chartInterval, symbol);
      paperMarkersRef.current?.setMarkers(markers);
    } catch {
      paperMarkersRef.current?.setMarkers([]);
    }
  }, [symbol, chartInterval, showPaperMarkers]);

  useEffect(() => {
    void refreshManualPaperPositions();
    setPaperHint(null);
  }, [refreshManualPaperPositions]);

  useEffect(() => {
    setLiveMarkPrice(null);
  }, [symbol]);

  const submitPaperOrder = useCallback(
    async (side: "buy" | "sell") => {
      setPaperBusy(true);
      setPaperHint(null);
      try {
        const qtyNum = Number(paperQty);
        const body =
          side === "buy"
            ? { symbol: symbol.trim(), side: "buy" as const, qty: qtyNum }
            : { symbol: symbol.trim(), side: "sell" as const };
        if (side === "buy" && (!Number.isFinite(qtyNum) || qtyNum <= 0)) {
          setPaperHint("Enter a valid quantity.");
          return;
        }
        const res = await fetch("/api/paper/orders", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          setPaperHint(typeof j.error === "string" ? j.error : `Order failed (${res.status})`);
          return;
        }
        const px = Number(j.price);
        setPaperHint(
          side === "buy"
            ? `Filled buy ≈ ${Number.isFinite(px) ? px.toLocaleString(undefined, { maximumFractionDigits: 8 }) : "—"}`
            : `Filled sell ≈ ${Number.isFinite(px) ? px.toLocaleString(undefined, { maximumFractionDigits: 8 }) : "—"}`
        );
        await refreshManualPaperPositions();
        await refreshPaperMarkersOnly();
        syncPaperPriceLinesRef.current?.();
      } finally {
        setPaperBusy(false);
      }
    },
    [symbol, paperQty, refreshManualPaperPositions, refreshPaperMarkersOnly]
  );

  useEffect(() => {
    if (status !== "ready") return;
    syncPaperPriceLinesRef.current?.();
  }, [manualPaperPosition, status]);

  useEffect(() => {
    const area = chartAreaRef.current;
    if (!area) return;

    let cancelled = false;
    let loadOlderDebounce: ReturnType<typeof setTimeout> | undefined;
    let unsubscribeVisibleRange: (() => void) | undefined;
    let unsubCandleDataChanged: (() => void) | undefined;
    let removePriceAxisWheelHandlers: (() => void) | undefined;

    chartRef.current?.remove();
    chartRef.current = null;
    seriesRef.current = null;
    volumeSeriesRef.current = null;
    emaSeriesRef.current = null;
    paperMarkersRef.current?.detach();
    paperMarkersRef.current = null;
    backtestMarkersRef.current?.detach();
    backtestMarkersRef.current = null;
    removePaperPriceLinesFromSeries();
    syncPaperPriceLinesRef.current = null;
    historyRef.current = [];
    wsRef.current?.close();
    wsRef.current = null;

    setReplayActive(false);
    setReplayPlaying(false);
    setReplayPicking(false);
    setReplayIndex(0);
    setStatus("loading");
    setErrorMsg(null);

    void (async () => {
      try {
        const initial = await fetchChartKlines(symbol, chartInterval, INITIAL_KLINES);
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => resolve());
          });
        });
        if (cancelled || !containerRef.current || !chartAreaRef.current) return;

        historyRef.current = [...initial];
        onHistoryChangeRef.current?.([...historyRef.current], chartInterval);

        const pw = chartAreaRef.current.clientWidth;
        const ph = Math.max(160, chartAreaRef.current.clientHeight);

        const chart = createChart(containerRef.current, {
          layout: {
            attributionLogo: false,
            background: { type: ColorType.Solid, color: TV.bg },
            textColor: TV.text,
            fontSize: 12,
          },
          grid: {
            vertLines: { color: TV.grid, visible: true },
            horzLines: { color: TV.grid, visible: true },
          },
          crosshair: {
            mode: CrosshairMode.Normal,
            vertLine: {
              labelBackgroundColor: "#758696",
              color: "rgba(117, 134, 150, 0.55)",
              width: 1,
            },
            horzLine: {
              labelBackgroundColor: "#758696",
              color: "rgba(117, 134, 150, 0.55)",
              width: 1,
            },
          },
          kineticScroll: { mouse: true, touch: true },
          handleScroll: {
            mouseWheel: true,
            pressedMouseMove: true,
            horzTouchDrag: true,
            vertTouchDrag: true,
          },
          handleScale: {
            mouseWheel: true,
            pinch: true,
            axisPressedMouseMove: { time: true, price: true },
            axisDoubleClickReset: { time: true, price: true },
          },
          timeScale: {
            timeVisible: true,
            secondsVisible: chartInterval === "1m" || chartInterval === "3m",
            borderColor: TV.border,
            rightOffset: 14,
            barSpacing: 6,
            minBarSpacing: 0.35,
            maxBarSpacing: 56,
          },
          localization: {
            locale: "en-US",
            priceFormatter: priceScaleFormatter,
          },
          rightPriceScale: {
            borderColor: TV.border,
            scaleMargins: { top: 0.06, bottom: 0.22 },
          },
          leftPriceScale: {
            visible: false,
          },
          width: pw,
          height: ph,
        });

        const candleSeries = chart.addSeries(CandlestickSeries, {
          upColor: TV.up,
          downColor: TV.down,
          borderVisible: false,
          wickUpColor: TV.upWick,
          wickDownColor: TV.downWick,
          priceScaleId: "right",
        });

        candleSeries.setData(initial);

        const paperMarkers = createSeriesMarkers(candleSeries, []);
        paperMarkersRef.current = paperMarkers as ISeriesMarkersPluginApi<UTCTimestamp>;

        const backtestMarkers = createSeriesMarkers(
          candleSeries,
          backtestOverlayRef.current?.showMarkers
            ? backtestTradesToSeriesMarkers(backtestOverlayRef.current.trades)
            : []
        );
        backtestMarkersRef.current = backtestMarkers as ISeriesMarkersPluginApi<UTCTimestamp>;

        const volumeSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: "volume" },
          priceScaleId: "volume",
          priceLineVisible: false,
          lastValueVisible: false,
          base: 0,
          color: TV.volUp,
        });

        chart.priceScale("volume").applyOptions({
          scaleMargins: { top: 0.82, bottom: 0 },
          borderVisible: false,
          entireTextOnly: false,
          visible: true,
        });

        chart.timeScale().fitContent();

        chartRef.current = chart;
        seriesRef.current = candleSeries;
        volumeSeriesRef.current = volumeSeries;

        const isOverRightPriceAxis = (event: MouseEvent | WheelEvent) => {
          const rect = containerRef.current?.getBoundingClientRect();
          if (!rect) return false;
          const priceAxisWidth = chart.priceScale("right").width();
          return (
            event.clientX >= rect.right - priceAxisWidth - 4 &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom
          );
        };

        const onPriceAxisWheel = (event: WheelEvent) => {
          if (drawingToolRef.current !== "pan" || !isOverRightPriceAxis(event)) return;
          const priceScale = chart.priceScale("right");
          const range = priceScale.getVisibleRange();
          if (!range) return;
          event.preventDefault();
          event.stopPropagation();

          const rect = containerRef.current?.getBoundingClientRect();
          const hoveredPrice =
            rect == null ? null : candleSeries.coordinateToPrice(event.clientY - rect.top);
          const anchor =
            typeof hoveredPrice === "number" && Number.isFinite(hoveredPrice)
              ? Math.min(range.to, Math.max(range.from, hoveredPrice))
              : (range.from + range.to) / 2;
          const factor = event.deltaY < 0 ? 0.88 : 1.12;
          const nextFrom = anchor - (anchor - range.from) * factor;
          const nextTo = anchor + (range.to - anchor) * factor;
          if (Number.isFinite(nextFrom) && Number.isFinite(nextTo) && nextTo > nextFrom) {
            priceScale.setVisibleRange({ from: nextFrom, to: nextTo });
          }
        };

        const onPriceAxisDoubleClick = (event: MouseEvent) => {
          if (!isOverRightPriceAxis(event)) return;
          chart.priceScale("right").setAutoScale(true);
        };

        containerRef.current.addEventListener("wheel", onPriceAxisWheel, { passive: false });
        containerRef.current.addEventListener("dblclick", onPriceAxisDoubleClick);
        removePriceAxisWheelHandlers = () => {
          containerRef.current?.removeEventListener("wheel", onPriceAxisWheel);
          containerRef.current?.removeEventListener("dblclick", onPriceAxisDoubleClick);
        };

        const repaintDrawings = () => {
          const canvas = drawingCanvasRef.current;
          const ch = chartRef.current;
          const ser = seriesRef.current;
          if (!canvas || !ch || !ser) return;
          paintChartDrawings(canvas, ch, ser, drawingsRef.current, drawingDraftRef.current, selectedDrawingIdRef.current);
        };
        repaintDrawingsRef.current = repaintDrawings;
        repaintDrawings();

        const repaintBacktestOverlay = () => {
          const canvas = backtestCanvasRef.current;
          const ch = chartRef.current;
          const ser = seriesRef.current;
          if (!canvas || !ch || !ser) return;
          paintBacktestOverlay(canvas, ch, ser, backtestOverlayRef.current);
        };
        repaintBacktestOverlayRef.current = repaintBacktestOverlay;
        repaintBacktestOverlay();

        const onCandleDataChanged = () => {
          repaintBacktestOverlayRef.current?.();
          repaintDrawingsRef.current?.();
        };
        candleSeries.subscribeDataChanged(onCandleDataChanged);
        unsubCandleDataChanged = () =>
          candleSeries.unsubscribeDataChanged(onCandleDataChanged);

        const applyVolume = () => {
          const api = volumeSeriesRef.current;
          if (!api) return;
          if (!showVolumeRef.current) {
            api.setData([]);
            return;
          }
          api.setData(
            renderedBars().map((b) => ({
              time: b.time,
              value: b.volume,
              color: b.close >= b.open ? TV.volUp : TV.volDown,
            }))
          );
        };
        applyVolumeRef.current = applyVolume;
        applyVolume();

        const emaSeries = chart.addSeries(LineSeries, {
          priceScaleId: "right",
          color: TV.ema,
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: true,
        });
        emaSeriesRef.current = emaSeries;

        const applyEma = () => {
          const emaApi = emaSeriesRef.current;
          if (!emaApi) return;
          const enabled = emaEnabledRef.current;
          const period = emaPeriodRef.current;
          emaApi.applyOptions({
            visible: enabled,
            title: `EMA ${period}`,
          });
          if (!enabled) {
            emaApi.setData([]);
            return;
          }
          emaApi.setData(candlesticksToEmaLine(renderedBars(), period));
        };
        applyEmaRef.current = applyEma;
        applyEma();

        const rebuildPaperPriceLines = () => {
          removePaperPriceLinesFromSeries();
          const pos = manualPaperPositionRef.current;
          if (!pos || cancelled) return;
          const lastClose = historyRef.current.at(-1)?.close ?? pos.entryPrice;
          liveMarkPriceSetterRef.current(lastClose);
          entryPriceLineRef.current = candleSeries.createPriceLine({
            price: pos.entryPrice,
            color: "#c2410c",
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "Entry",
          });
          markPriceLineRef.current = candleSeries.createPriceLine({
            price: lastClose,
            color: "#1d4ed8",
            lineWidth: 1,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: "Mark",
          });
        };
        syncPaperPriceLinesRef.current = rebuildPaperPriceLines;
        rebuildPaperPriceLines();

        const cutoffMs = Date.now() - LAZY_HISTORY_MONTHS_MAX * 30 * 24 * 60 * 60 * 1000;
        const cutoffSec = Math.floor(cutoffMs / 1000);

        let loadingOlderSync = false;
        let noMoreOlderSync = false;

        const loadOlderBars = async () => {
          if (cancelled || loadingOlderSync || noMoreOlderSync) return;
          const first = historyRef.current[0];
          if (!first) return;
          const oldestOpenMs = first.time * 1000;
          if (oldestOpenMs <= cutoffMs) {
            noMoreOlderSync = true;
            return;
          }

          loadingOlderSync = true;
          try {
            const older = await fetchChartKlinesBefore(
              symbol,
              chartInterval,
              oldestOpenMs,
              1000
            );
            if (cancelled) return;
            if (!older.length) {
              noMoreOlderSync = true;
              return;
            }
            const filtered = older.filter((b) => b.time >= cutoffSec);
            if (!filtered.length) {
              noMoreOlderSync = true;
              return;
            }

            const lr = chart.timeScale().getVisibleLogicalRange();
            const merged = mergeBarsByTime(filtered, historyRef.current);
            historyRef.current = merged;
            onHistoryChangeRef.current?.([...historyRef.current], chartInterval);
            candleSeries.setData(merged);
            applyVolumeRef.current();
            applyEmaRef.current();

            const lc = historyRef.current.at(-1)?.close;
            if (lc != null) {
              liveMarkPriceSetterRef.current(lc);
              if (manualPaperPositionRef.current && markPriceLineRef.current) {
                markPriceLineRef.current.applyOptions({ price: lc });
              }
            }

            if (lr && filtered.length > 0) {
              chart.timeScale().setVisibleLogicalRange({
                from: lr.from + filtered.length,
                to: lr.to + filtered.length,
              });
            }
          } catch {
            /* ignore single failed page */
          } finally {
            loadingOlderSync = false;
          }
        };

        const onVisibleLogicalRangeChange = () => {
          repaintBacktestOverlayRef.current?.();
          repaintDrawingsRef.current?.();
          if (cancelled || loadingOlderSync || noMoreOlderSync) return;
          const ts = chart.timeScale();
          const range = ts.getVisibleLogicalRange();
          if (!range) return;
          const info = candleSeries.barsInLogicalRange(range);
          if (!info || info.barsBefore >= BARS_BEFORE_LOAD_MORE) return;

          if (loadOlderDebounce) clearTimeout(loadOlderDebounce);
          loadOlderDebounce = setTimeout(() => {
            void loadOlderBars();
          }, LOAD_OLDER_DEBOUNCE_MS);
        };

        chart.timeScale().subscribeVisibleLogicalRangeChange(onVisibleLogicalRangeChange);
        unsubscribeVisibleRange = () =>
          chart.timeScale().unsubscribeVisibleLogicalRangeChange(onVisibleLogicalRangeChange);

        if (supportsBinanceLiveStream(symbol)) {
          const url = binanceSpotKlineStreamUrl(symbol, chartInterval);
          const ws = new WebSocket(url);
          wsRef.current = ws;

          ws.onmessage = (ev) => {
            if (cancelled || !seriesRef.current) return;
            try {
              const parsed = JSON.parse(ev.data as string) as unknown;
              const candle = candleFromBinanceKlineMessage(parsed);
              if (!candle) return;
              const h = historyRef.current;
              const last = h[h.length - 1];
              if (last && last.time === candle.time) {
                h[h.length - 1] = candle;
              } else if (!last || candle.time > last.time) {
                h.push(candle);
                if (h.length > 150_000) h.shift();
              }
              if (!replayActiveRef.current) {
                seriesRef.current.update(candle);
              }
              onHistoryChangeRef.current?.([...h], chartInterval);
              if (!replayActiveRef.current) {
                applyVolumeRef.current();
                applyEmaRef.current();
                liveMarkPriceSetterRef.current(candle.close);
              }
              if (manualPaperPositionRef.current && markPriceLineRef.current) {
                markPriceLineRef.current.applyOptions({ price: candle.close });
              }
            } catch {
              /* ignore malformed frames */
            }
          };

          ws.onerror = () => {
            if (!cancelled) setErrorMsg((m) => m ?? "WebSocket error — live updates may pause.");
          };
        } else {
          const latest = historyRef.current.at(-1)?.close;
          if (latest != null) liveMarkPriceSetterRef.current(latest);
          setErrorMsg("Free Yahoo data: historical candles only, no live stream.");
        }

        setStatus("ready");
      } catch (e) {
        if (cancelled) return;
        setStatus("error");
        setErrorMsg(e instanceof Error ? e.message : "Failed to load candles");
      }
    })();

    const ro = new ResizeObserver(() => {
      if (!chartAreaRef.current || !chartRef.current) return;
      const { clientWidth, clientHeight } = chartAreaRef.current;
      chartRef.current.applyOptions({
        width: clientWidth,
        height: Math.max(160, clientHeight),
      });
      repaintBacktestOverlayRef.current?.();
      repaintDrawingsRef.current?.();
    });
    ro.observe(area);

    return () => {
      cancelled = true;
      if (loadOlderDebounce) clearTimeout(loadOlderDebounce);
      unsubCandleDataChanged?.();
      unsubCandleDataChanged = undefined;
      unsubscribeVisibleRange?.();
      removePriceAxisWheelHandlers?.();
      removePriceAxisWheelHandlers = undefined;
      ro.disconnect();
      wsRef.current?.close();
      wsRef.current = null;
      paperMarkersRef.current?.detach();
      paperMarkersRef.current = null;
      backtestMarkersRef.current?.detach();
      backtestMarkersRef.current = null;
      repaintBacktestOverlayRef.current = null;
      candleCloseLineRef.current = null;
      removePaperPriceLinesFromSeries();
      syncPaperPriceLinesRef.current = null;
      chartRef.current?.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volumeSeriesRef.current = null;
      emaSeriesRef.current = null;
      historyRef.current = [];
    };
  }, [symbol, chartInterval]);

  useEffect(() => {
    if (status !== "ready") return;

    if (!showPaperMarkers) {
      paperMarkersRef.current?.setMarkers([]);
      return;
    }

    let cancelled = false;

    const refresh = async () => {
      try {
        const res = await fetch(
          `/api/trades?symbol=${encodeURIComponent(symbol)}&limit=500`,
          { credentials: "same-origin" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { trades: PaperTradeChartRow[] };
        const markers = paperTradesToSeriesMarkers(data.trades ?? [], chartInterval, symbol);
        paperMarkersRef.current?.setMarkers(markers);
      } catch {
        if (!cancelled) paperMarkersRef.current?.setMarkers([]);
      }
    };

    void refresh();
    const id = setInterval(refresh, 25_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [symbol, chartInterval, showPaperMarkers, status]);

  useEffect(() => {
    applyEmaRef.current();
  }, [emaEnabled, emaPeriod]);

  useEffect(() => {
    applyVolumeRef.current();
  }, [showVolume]);

  useEffect(() => {
    const id = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const activeBar = renderedBars().at(-1);
    if (!activeBar) {
      if (candleCloseLineRef.current) {
        series.removePriceLine(candleCloseLineRef.current);
        candleCloseLineRef.current = null;
      }
      return;
    }

    const closeAt = Number(activeBar.time) * 1000 + binanceIntervalDurationMs(chartInterval);
    const title = formatCountdown(closeAt - clockNow);
    const options = {
      price: Number(activeBar.close),
      color: "#2962ff",
      lineVisible: false,
      axisLabelVisible: true,
      title,
    };

    if (!candleCloseLineRef.current) {
      candleCloseLineRef.current = series.createPriceLine(options);
    } else {
      candleCloseLineRef.current.applyOptions(options);
    }
    // renderedBars intentionally reads refs synced above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clockNow, chartInterval, replayActive, replayIndex, status]);

  useEffect(() => {
    if (!replayActive) return;
    const bars = renderedBars();
    seriesRef.current?.setData(bars);
    applyVolumeRef.current();
    applyEmaRef.current();
    const last = bars.at(-1);
    if (last) liveMarkPriceSetterRef.current(last.close);
    repaintBacktestOverlayRef.current?.();
    repaintDrawingsRef.current?.();
    // renderedBars intentionally reads refs synced above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayActive, replayIndex]);

  useEffect(() => {
    if (!replayActive || !replayPlaying) return;
    const delay = Math.max(80, 900 / replaySpeed);
    const id = window.setInterval(() => {
      setReplayIndex((idx) => {
        const next = Math.min(historyRef.current.length - 1, idx + 1);
        if (next >= historyRef.current.length - 1) {
          setReplayPlaying(false);
        }
        return next;
      });
    }, delay);
    return () => window.clearInterval(id);
  }, [replayActive, replayPlaying, replaySpeed]);

  function startReplay() {
    const total = historyRef.current.length;
    if (total < 5) return;
    setReplayPicking(true);
    setReplayActive(false);
    setReplayPlaying(false);
  }

  function replayIndexFromClientX(clientX: number): number | null {
    const container = containerRef.current;
    const chart = chartRef.current;
    if (!container || !chart) return null;
    const rect = container.getBoundingClientRect();
    const rawTime = chart.timeScale().coordinateToTime(clientX - rect.left);
    if (typeof rawTime !== "number") return null;
    const bars = historyRef.current;
    if (bars.length === 0) return null;
    let bestIndex = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < bars.length; i++) {
      const distance = Math.abs(Number(bars[i].time) - rawTime);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    return Math.max(0, Math.min(bars.length - 1, bestIndex));
  }

  function startReplayAt(index: number) {
    const total = historyRef.current.length;
    if (total < 5) return;
    const safeIndex = Math.max(0, Math.min(total - 1, index));
    replayActiveRef.current = true;
    replayIndexRef.current = safeIndex;
    setReplayPicking(false);
    setReplayActive(true);
    setReplayPlaying(false);
    setReplayIndex(safeIndex);
  }

  function exitReplay() {
    replayActiveRef.current = false;
    replayIndexRef.current = 0;
    replayPickingRef.current = false;
    setReplayPlaying(false);
    setReplayActive(false);
    setReplayPicking(false);
    setReplayIndex(0);
    seriesRef.current?.setData(historyRef.current);
    applyVolumeRef.current();
    applyEmaRef.current();
    const last = historyRef.current.at(-1);
    if (last) liveMarkPriceSetterRef.current(last.close);
    repaintBacktestOverlayRef.current?.();
    repaintDrawingsRef.current?.();
  }

  function stepReplay() {
    setReplayIndex((idx) => Math.min(historyRef.current.length - 1, idx + 1));
  }

  function drawingPoint(drawing: ChartDrawing, point: "start" | "end") {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return null;
    const t = point === "start" ? drawing.t1 : drawing.t2;
    const p = point === "start" ? drawing.p1 : drawing.p2;
    const x = chart.timeScale().timeToCoordinate(t);
    const y = series.priceToCoordinate(p);
    if (x == null || y == null) return null;
    return { x, y };
  }

  function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
    const dx = bx - ax;
    const dy = by - ay;
    if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function distanceToPoint(px: number, py: number, x: number, y: number) {
    return Math.hypot(px - x, py - y);
  }

  function hitTestDrawing(clientX: number, clientY: number): DrawingHit | null {
    const container = containerRef.current;
    const series = seriesRef.current;
    if (!container || !series) return null;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const tolerance = 10;
    const handleTolerance = 12;

    for (let i = drawingsRef.current.length - 1; i >= 0; i--) {
      const drawing = drawingsRef.current[i];
      const start = drawingPoint(drawing, "start");
      const end = drawingPoint(drawing, "end");
      if (!start || !end) continue;

      if (distanceToPoint(x, y, start.x, start.y) <= handleTolerance) {
        return { drawing, handle: "start" };
      }
      if (distanceToPoint(x, y, end.x, end.y) <= handleTolerance) {
        return { drawing, handle: "end" };
      }

      if (drawing.kind === "support-resistance") {
        if (Math.abs(y - start.y) <= tolerance) return { drawing, handle: "body" };
        continue;
      }

      if (drawing.kind === "rectangle") {
        const left = Math.min(start.x, end.x);
        const right = Math.max(start.x, end.x);
        const top = Math.min(start.y, end.y);
        const bottom = Math.max(start.y, end.y);
        const cornerStartEnd = { x: start.x, y: end.y };
        const cornerEndStart = { x: end.x, y: start.y };
        if (distanceToPoint(x, y, cornerStartEnd.x, cornerStartEnd.y) <= handleTolerance) {
          return { drawing, handle: "corner-start-end" };
        }
        if (distanceToPoint(x, y, cornerEndStart.x, cornerEndStart.y) <= handleTolerance) {
          return { drawing, handle: "corner-end-start" };
        }
        const nearHorizontal =
          x >= left - tolerance &&
          x <= right + tolerance &&
          (Math.abs(y - top) <= tolerance || Math.abs(y - bottom) <= tolerance);
        const nearVertical =
          y >= top - tolerance &&
          y <= bottom + tolerance &&
          (Math.abs(x - left) <= tolerance || Math.abs(x - right) <= tolerance);
        const inside = x >= left && x <= right && y >= top && y <= bottom;
        if (nearHorizontal || nearVertical || inside) return { drawing, handle: "body" };
        continue;
      }

      if (drawing.kind === "fibonacci") {
        const left = Math.min(start.x, end.x);
        const right = Math.max(start.x, end.x);
        if (x < left - tolerance || x > right + tolerance) continue;
        const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        for (const level of levels) {
          const price = drawing.p1 + (drawing.p2 - drawing.p1) * level;
          const levelY = series.priceToCoordinate(price);
          if (levelY != null && Math.abs(y - levelY) <= tolerance) {
            return { drawing, handle: "body" };
          }
        }
        continue;
      }

      if (distanceToSegment(x, y, start.x, start.y, end.x, end.y) <= tolerance) {
        return { drawing, handle: "body" };
      }
    }

    return null;
  }

  function shiftDrawing(drawing: ChartDrawing, deltaTime: number, deltaPrice: number): ChartDrawing {
    return {
      ...drawing,
      t1: (Number(drawing.t1) + deltaTime) as UTCTimestamp,
      t2: (Number(drawing.t2) + deltaTime) as UTCTimestamp,
      p1: drawing.p1 + deltaPrice,
      p2: drawing.p2 + deltaPrice,
    };
  }

  function editDrawingWithHandle(
    drawing: ChartDrawing,
    handle: DrawingEditHandle,
    pt: { time: UTCTimestamp; price: number },
    deltaTime: number,
    deltaPrice: number
  ): ChartDrawing {
    if (handle === "body") return shiftDrawing(drawing, deltaTime, deltaPrice);
    if (drawing.kind === "support-resistance") {
      return { ...drawing, p1: pt.price, p2: pt.price };
    }
    if (handle === "start") {
      return { ...drawing, t1: pt.time, p1: pt.price };
    }
    if (handle === "end") {
      return { ...drawing, t2: pt.time, p2: pt.price };
    }
    if (handle === "corner-start-end") {
      return { ...drawing, t1: pt.time, p2: pt.price };
    }
    return { ...drawing, t2: pt.time, p1: pt.price };
  }

  function onChartPointerDownCapture(e: React.PointerEvent<HTMLDivElement>) {
    if (replayPickingRef.current) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("button,input,textarea,select")) return;
      const index = replayIndexFromClientX(e.clientX);
      if (index == null) return;
      e.preventDefault();
      e.stopPropagation();
      startReplayAt(index);
      return;
    }

    if (drawingToolRef.current !== "pan") return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button,input,textarea,select")) return;
    const hit = hitTestDrawing(e.clientX, e.clientY);
    if (!hit) {
      if (selectedDrawingIdRef.current) {
        setSelectedDrawingId(null);
        setDrawingSettingsOpen(false);
      }
      return;
    }

    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;
    const pt = chartPointFromClient(container, chart, series, e.clientX, e.clientY);
    if (!pt) return;

    e.preventDefault();
    e.stopPropagation();
    setSelectedDrawingId(hit.drawing.id);
    setDrawingSettingsOpen(false);
    drawingEditDragRef.current = {
      pointerId: e.pointerId,
      drawingId: hit.drawing.id,
      handle: hit.handle,
      last: pt,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onChartPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = drawingEditDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;
    const pt = chartPointFromClient(container, chart, series, e.clientX, e.clientY);
    if (!pt) return;

    const deltaTime = Number(pt.time) - Number(drag.last.time);
    const deltaPrice = pt.price - drag.last.price;
    drawingEditDragRef.current = { ...drag, last: pt };
    setDrawings((prev) =>
      prev.map((drawing) =>
        drawing.id === drag.drawingId
          ? editDrawingWithHandle(drawing, drag.handle, pt, deltaTime, deltaPrice)
          : drawing
      )
    );
  }

  function onChartPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = drawingEditDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    drawingEditDragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }
  }

  const onDrawingPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const tool = drawingToolRef.current;
    if (tool === "pan") return;
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;
    const pt = chartPointFromClient(container, chart, series, e.clientX, e.clientY);
    if (!pt) return;
    e.preventDefault();
    e.stopPropagation();
    if (tool === "support-resistance") {
      const id = nanoid();
      const row: ChartDrawing = {
        id,
        kind: "support-resistance",
        t1: pt.time,
        p1: pt.price,
        t2: pt.time,
        p2: pt.price,
        settings: defaultDrawingSettings(tool),
      };
      setDrawings((prev) => [...prev, row]);
      setSelectedDrawingId(id);
      setDrawingSettingsOpen(false);
      setDrawingTool("pan");
      return;
    }
    drawingDragRef.current = { pointerId: e.pointerId };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    drawingDraftRef.current = {
      kind: tool,
      t1: pt.time,
      p1: pt.price,
      t2: pt.time,
      p2: pt.price,
    };
    repaintDrawingsRef.current?.();
  }, []);

  const onDrawingPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = drawingDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const d = drawingDraftRef.current;
    if (!d) return;
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;
    const pt = chartPointFromClient(container, chart, series, e.clientX, e.clientY);
    if (!pt) return;
    d.t2 = pt.time;
    d.p2 = pt.price;
    repaintDrawingsRef.current?.();
  }, []);

  const finishDrawingStroke = useCallback(() => {
    const d = drawingDraftRef.current;
    drawingDraftRef.current = null;
    drawingDragRef.current = null;
    if (!d) {
      repaintDrawingsRef.current?.();
      return;
    }
    const moved =
      Number(d.t1) !== Number(d.t2) ||
      Math.abs(d.p1 - d.p2) > Math.max(1e-12, Math.abs(d.p1) * 1e-12);
    if (!moved) {
      const bars = historyRef.current;
      const recent = bars.slice(-50);
      const avgStep =
        recent.length > 1
          ? Math.max(60, Math.round((recent.at(-1)!.time - recent[0].time) / (recent.length - 1)))
          : 300;
      d.t2 = (Number(d.t1) + avgStep * 24) as UTCTimestamp;
      const priceStep = Math.max(Math.abs(d.p1) * 0.006, 1e-8);
      d.p2 = d.kind === "rectangle" ? d.p1 - priceStep : d.p1 + priceStep;
    }
    const id = nanoid();
    const row: ChartDrawing = {
      id,
      kind: d.kind,
      t1: d.t1,
      p1: d.p1,
      t2: d.t2,
      p2: d.p2,
      settings: defaultDrawingSettings(d.kind),
    };
    setDrawings((prev) => [...prev, row]);
    setSelectedDrawingId(id);
    setDrawingTool("pan");
  }, []);

  const onDrawingPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = drawingDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        /* ignore */
      }
      finishDrawingStroke();
    },
    [finishDrawingStroke]
  );

  const selectedDrawing = drawings.find((drawing) => drawing.id === selectedDrawingId) ?? null;
  const selectedDrawingToolbarStyle = (() => {
    if (!selectedDrawing) return null;
    const start = drawingPoint(selectedDrawing, "start");
    const end = drawingPoint(selectedDrawing, "end");
    const area = chartAreaRef.current;
    if (!start || !end || !area) return null;

    const toolbarWidth = 360;
    const midX =
      selectedDrawing.kind === "support-resistance"
        ? Math.min(area.clientWidth - 40, Math.max(130, area.clientWidth / 2))
        : (start.x + end.x) / 2;
    const topY = selectedDrawing.kind === "support-resistance" ? start.y : Math.min(start.y, end.y);
    const left = Math.min(
      Math.max(72, midX - toolbarWidth / 2),
      Math.max(72, area.clientWidth - toolbarWidth - 12)
    );
    const top = Math.max(12, Math.min(topY - 54, Math.max(12, area.clientHeight - 108)));
    return { left, top };
  })();

  function updateSelectedDrawingSettings(settings: Partial<NonNullable<ChartDrawing["settings"]>>) {
    if (!selectedDrawing) return;
    setDrawings((prev) =>
      prev.map((drawing) =>
        drawing.id === selectedDrawing.id
          ? {
              ...drawing,
              settings: { ...drawing.settings, ...settings },
            }
          : drawing
      )
    );
  }

  function deleteSelectedDrawing() {
    if (!selectedDrawing) return;
    setDrawings((prev) => prev.filter((drawing) => drawing.id !== selectedDrawing.id));
    setSelectedDrawingId(null);
    setDrawingSettingsOpen(false);
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[#f4f7ff]">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border border-[#dbe7ff] bg-white shadow-[0_18px_50px_rgba(41,98,255,0.08)]">
        <div className="shrink-0 border-b border-[#dbe7ff] bg-gradient-to-r from-[#f8fbff] via-white to-[#eef5ff] px-3 py-2 shadow-sm sm:px-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="size-2.5 rounded-full bg-[#2962ff] shadow-[0_0_0_4px_rgba(41,98,255,0.12)]" />
              <span className="truncate text-[15px] font-semibold tracking-tight text-[#0f172a] tabular-nums">
                {formatWatchlistLabel(symbol)}
              </span>
            </div>

            <nav
              className="flex flex-wrap gap-0.5 rounded-full border border-[#dbe7ff] bg-[#edf4ff] p-0.5 shadow-inner"
              aria-label="Interval"
            >
              {INTERVALS.map((iv) => (
                <button
                  key={iv}
                  type="button"
                  onClick={() => setChartInterval(iv)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-all duration-200",
                    chartInterval === iv
                      ? "bg-[#2962ff] text-white shadow-sm shadow-[#2962ff]/30"
                      : "text-[#5b6475] hover:bg-white/80 hover:text-[#0f172a]"
                  )}
                >
                  {iv === "1d" ? "D" : iv}
                </button>
              ))}
            </nav>

            <button
              type="button"
              onClick={onOpenIndicators}
              className="rounded-full border border-[#bfdbfe] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1d4ed8] shadow-sm shadow-[#2962ff]/10 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2962ff] hover:bg-[#eff6ff] hover:text-[#1e40af] hover:shadow-md"
            >
              Indicators
            </button>

            {!replayActive ? (
              <button
                type="button"
                onClick={() => {
                  if (replayPicking) {
                    setReplayPicking(false);
                  } else {
                    startReplay();
                  }
                }}
                disabled={historyRef.current.length < 5}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-sm shadow-[#2962ff]/10 transition-all duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0",
                  replayPicking
                    ? "border-[#2962ff] bg-[#2962ff] text-white"
                    : "border-[#bfdbfe] bg-white text-[#1d4ed8] hover:border-[#2962ff] hover:bg-[#eff6ff]"
                )}
              >
                <Play className="size-3.5" aria-hidden />
                {replayPicking ? "Click candle…" : "Bar Replay"}
              </button>
            ) : (
              <div className="flex items-center gap-1 rounded-full border border-[#bfdbfe] bg-white p-1 shadow-sm shadow-[#2962ff]/10">
                <button
                  type="button"
                  onClick={() => setReplayPlaying((v) => !v)}
                  className="inline-flex size-7 items-center justify-center rounded-full bg-[#2962ff] text-white shadow-sm transition-transform hover:scale-105"
                  aria-label={replayPlaying ? "Pause replay" : "Play replay"}
                >
                  {replayPlaying ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={stepReplay}
                  className="inline-flex size-7 items-center justify-center rounded-full text-[#1d4ed8] transition-colors hover:bg-[#eff6ff]"
                  aria-label="Step forward"
                >
                  <StepForward className="size-3.5" aria-hidden />
                </button>
                <select
                  value={replaySpeed}
                  onChange={(e) => setReplaySpeed(Number(e.target.value) as (typeof REPLAY_SPEEDS)[number])}
                  className="rounded-full border border-[#dbe7ff] bg-[#f8fbff] px-2 py-1 text-[11px] font-semibold text-[#475569] outline-none"
                  aria-label="Replay speed"
                >
                  {REPLAY_SPEEDS.map((speed) => (
                    <option key={speed} value={speed}>
                      {speed}x
                    </option>
                  ))}
                </select>
                <span className="px-1.5 text-[11px] font-semibold tabular-nums text-[#64748b]">
                  {Math.min(replayIndex + 1, historyRef.current.length)}/{historyRef.current.length}
                </span>
                <button
                  type="button"
                  onClick={exitReplay}
                  className="inline-flex size-7 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-red-50 hover:text-red-600"
                  aria-label="Exit replay"
                  title="Exit replay"
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                </button>
              </div>
            )}

            <div className="ml-auto flex flex-wrap items-center gap-3">
              {status === "loading" ? (
                <span className="text-[11px] text-[#787b86]">Loading…</span>
              ) : null}
              <label className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-[11px] text-[#5b6475] transition-colors hover:bg-white/80 hover:text-[#0f172a]">
                <input
                  type="checkbox"
                  checked={showPaperMarkers}
                  onChange={(e) => setShowPaperMarkers(e.target.checked)}
                  className="size-3.5 rounded border-[#d1d4dc] accent-[#2962ff]"
                />
                Trade fills
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-[11px] text-[#5b6475] transition-colors hover:bg-white/80 hover:text-[#0f172a]">
                <input
                  type="checkbox"
                  checked={showVolume}
                  onChange={(e) => {
                    setShowVolume(e.target.checked);
                    onToggleStudy?.("volume", e.target.checked);
                  }}
                  className="size-3.5 rounded border-[#d1d4dc] accent-[#2962ff]"
                />
                Vol
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-[11px] text-[#5b6475] transition-colors hover:bg-white/80 hover:text-[#0f172a]">
                <input
                  type="checkbox"
                  checked={emaEnabled}
                  onChange={(e) => {
                    setEmaEnabled(e.target.checked);
                    onToggleStudy?.("ema20", e.target.checked);
                  }}
                  className="size-3.5 rounded border-[#d1d4dc] accent-[#2962ff]"
                />
                EMA
              </label>
              <label className="flex items-center gap-1 text-[11px] text-[#787b86]">
                <span className="hidden sm:inline">Len</span>
                <input
                  type="number"
                  min={2}
                  max={500}
                  value={emaPeriodClamped}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (Number.isNaN(n)) return;
                    setEmaPeriod(Math.min(500, Math.max(2, n)));
                  }}
                  disabled={!emaEnabled}
                  className={cn(
                    "w-12 rounded-full border border-[#bfdbfe] bg-white px-1 py-0.5 text-center text-[11px] tabular-nums text-[#0f172a] shadow-sm",
                    "transition-all focus:border-[#2962ff] focus:outline-none focus:ring-2 focus:ring-[#2962ff]/20",
                    !emaEnabled && "cursor-not-allowed opacity-50"
                  )}
                />
              </label>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#dbe7ff] pt-2">
            <span className="rounded-full bg-[#eff6ff] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#1d4ed8]">
              Paper spot
            </span>
            <label className="flex items-center gap-1 text-[11px] text-[#787b86]">
              Qty
              <input
                type="text"
                inputMode="decimal"
                value={paperQty}
                onChange={(e) => setPaperQty(e.target.value)}
                disabled={paperBusy}
                className={cn(
                  "w-20 rounded-full border border-[#bfdbfe] bg-white px-2 py-0.5 text-[11px] tabular-nums text-[#0f172a] shadow-sm",
                  "transition-all focus:border-[#2962ff] focus:outline-none focus:ring-2 focus:ring-[#2962ff]/20"
                )}
              />
            </label>
            <button
              type="button"
              disabled={paperBusy || status !== "ready"}
              onClick={() => void submitPaperOrder("buy")}
              className={cn(
                "rounded-full px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition-all duration-200",
                "bg-[#089981] shadow-emerald-500/20 hover:-translate-y-0.5 hover:bg-[#047857] hover:shadow-md disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-40"
              )}
            >
              Buy
            </button>
            <button
              type="button"
              disabled={paperBusy || status !== "ready" || !manualPaperPosition}
              onClick={() => void submitPaperOrder("sell")}
              className={cn(
                "rounded-full px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition-all duration-200",
                "bg-[#f23645] shadow-red-500/20 hover:-translate-y-0.5 hover:bg-[#dc2626] hover:shadow-md disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-40"
              )}
            >
              Sell
            </button>
            <div className="min-w-0 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-[#434651]">
              {liveMarkPrice != null ? (
                <span>
                  Last{" "}
                  <span className="font-semibold text-[#131722]">
                    {liveMarkPrice.toLocaleString(undefined, { maximumFractionDigits: 8 })}
                  </span>
                </span>
              ) : (
                <span className="text-[#787b86]">Last —</span>
              )}
              {manualPaperPosition ? (
                <>
                  <span>
                    Entry{" "}
                    <span className="font-semibold text-[#c2410c]">
                      {manualPaperPosition.entryPrice.toLocaleString(undefined, {
                        maximumFractionDigits: 8,
                      })}
                    </span>
                  </span>
                  <span>
                    Size{" "}
                    <span className="font-semibold text-[#131722]">{manualPaperPosition.qty}</span>
                  </span>
                  {paperUnrealized != null ? (
                    <span>
                      uPnL{" "}
                      <span
                        className={cn(
                          "font-semibold",
                          paperUnrealized >= 0 ? "text-[#089981]" : "text-[#f23645]"
                        )}
                      >
                        {paperUnrealized >= 0 ? "+" : ""}
                        {paperUnrealized.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                      </span>
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="text-[#787b86]">Flat — buy to open</span>
              )}
            </div>
            {paperHint ? (
              <span
                className={cn(
                  "max-w-full truncate text-[11px]",
                  paperHint.startsWith("Filled") ? "text-[#434651]" : "text-red-600"
                )}
              >
                {paperHint}
              </span>
            ) : null}
          </div>

          {status === "error" ? (
            <p className="mt-2 text-[12px] text-red-600">{errorMsg ?? "Chart failed to load"}</p>
          ) : null}
        </div>

        <div
          ref={chartAreaRef}
          className="relative min-h-0 flex-1 bg-gradient-to-br from-white via-white to-[#f8fbff]"
          onPointerDownCapture={onChartPointerDownCapture}
          onPointerMove={onChartPointerMove}
          onPointerUp={onChartPointerUp}
          onPointerCancel={onChartPointerUp}
        >
          <div
            ref={containerRef}
            className={cn(
              "absolute inset-0",
              status === "loading" ? "opacity-50" : "opacity-100",
              replayPicking && "cursor-crosshair"
            )}
          />
          {replayPicking ? (
            <div className="pointer-events-none absolute left-1/2 top-4 z-[30] -translate-x-1/2 rounded-full border border-[#bfdbfe] bg-white/95 px-4 py-2 text-xs font-semibold text-[#1d4ed8] shadow-xl shadow-[#2962ff]/10 backdrop-blur">
              Click any candle to hide candles after it and start replay
            </div>
          ) : null}
          <div className="absolute left-3 top-1/2 z-[30] flex -translate-y-1/2 flex-col gap-1 rounded-2xl border border-[#dbe7ff] bg-white/90 p-1.5 shadow-xl shadow-[#2962ff]/10 backdrop-blur">
            {DRAWING_TOOLS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setDrawingTool(id)}
                title={label}
                aria-label={label}
                className={cn(
                  "inline-flex size-9 items-center justify-center rounded-xl transition-all duration-200 hover:-translate-y-0.5",
                  drawingTool === id
                    ? "bg-[#2962ff] text-white shadow-md shadow-[#2962ff]/25"
                    : "text-[#64748b] hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                )}
              >
                <Icon className="size-4" aria-hidden />
              </button>
            ))}
            <div className="my-1 h-px bg-[#dbe7ff]" />
            <button
              type="button"
              disabled={!selectedDrawing}
              onClick={() => setDrawingSettingsOpen(true)}
              title="Drawing settings"
              aria-label="Drawing settings"
              className="inline-flex size-9 items-center justify-center rounded-xl text-[#64748b] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#eff6ff] hover:text-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:translate-y-0"
            >
              <Settings className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              disabled={!selectedDrawing && drawings.length === 0}
              onClick={() => {
                if (selectedDrawing) {
                  setDrawings((prev) => prev.filter((drawing) => drawing.id !== selectedDrawing.id));
                  setSelectedDrawingId(null);
                  setDrawingSettingsOpen(false);
                } else {
                  setDrawings([]);
                }
              }}
              title={selectedDrawing ? "Delete selected drawing" : "Clear drawings"}
              aria-label={selectedDrawing ? "Delete selected drawing" : "Clear drawings"}
              className="inline-flex size-9 items-center justify-center rounded-xl text-[#64748b] transition-all duration-200 hover:-translate-y-0.5 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:translate-y-0"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>

          {selectedDrawing && selectedDrawingToolbarStyle ? (
            <div
              style={selectedDrawingToolbarStyle}
              className="absolute z-[35] flex items-center gap-1 rounded-lg border border-[#e5e7eb] bg-white/95 px-2 py-1.5 text-xs text-[#111827] shadow-xl shadow-[#0f172a]/10 backdrop-blur"
            >
              <span className="mx-1 h-5 border-l border-dashed border-[#cbd5e1]" aria-hidden />
              <input
                type="color"
                value={selectedDrawing.settings?.color ?? "#2962ff"}
                onChange={(e) => updateSelectedDrawingSettings({ color: e.target.value })}
                title="Line color"
                aria-label="Line color"
                className="h-7 w-7 cursor-pointer rounded border border-[#e5e7eb] bg-white p-0.5"
              />
              {selectedDrawing.kind === "rectangle" ? (
                <input
                  type="color"
                  value={selectedDrawing.settings?.fillColor ?? selectedDrawing.settings?.color ?? "#2962ff"}
                  onChange={(e) => updateSelectedDrawingSettings({ fillColor: e.target.value })}
                  title="Fill color"
                  aria-label="Fill color"
                  className="h-7 w-7 cursor-pointer rounded border border-[#e5e7eb] bg-white p-0.5"
                />
              ) : null}
              <select
                value={clampDrawingLineWidth(selectedDrawing.settings?.lineWidth)}
                onChange={(e) => updateSelectedDrawingSettings({ lineWidth: clampDrawingLineWidth(e.target.value) })}
                title="Line width"
                aria-label="Line width"
                className="h-7 rounded border border-transparent bg-white px-1 text-xs font-medium outline-none hover:border-[#dbe7ff] hover:bg-[#f8fbff]"
              >
                {[1, 2, 3, 4, 6, 8, 10].map((width) => (
                  <option key={width} value={width}>
                    {width}px
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setDrawingSettingsOpen(true)}
                className="inline-flex size-7 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                title="More drawing settings"
                aria-label="More drawing settings"
              >
                <Settings className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={deleteSelectedDrawing}
                className="inline-flex size-7 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-red-50 hover:text-red-600"
                title="Delete drawing"
                aria-label="Delete drawing"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
              <span className="px-1 text-lg leading-none text-[#64748b]" aria-hidden>
                ...
              </span>
            </div>
          ) : null}

          {drawingSettingsOpen && selectedDrawing ? (
            <div
              style={
                selectedDrawingToolbarStyle
                  ? {
                      left: selectedDrawingToolbarStyle.left,
                      top: selectedDrawingToolbarStyle.top + 44,
                    }
                  : undefined
              }
              className="absolute left-16 top-14 z-[40] w-72 rounded-2xl border border-[#dbe7ff] bg-white p-3 text-xs text-[#475569] shadow-2xl shadow-[#0f172a]/15"
            >
              <div className="flex items-center justify-between border-b border-[#dbe7ff] pb-2">
                <div>
                  <p className="font-semibold text-[#0f172a]">Drawing settings</p>
                  <p className="mt-0.5 capitalize text-[11px] text-[#64748b]">
                    {selectedDrawing.kind.replace("-", " ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawingSettingsOpen(false)}
                  className="rounded-full px-2 py-1 text-[#64748b] hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                >
                  ×
                </button>
              </div>
              <div className="mt-3 grid gap-3">
                <label className="grid gap-1">
                  Label
                  <input
                    type="text"
                    value={selectedDrawing.settings?.label ?? ""}
                    onChange={(e) =>
                      setDrawings((prev) =>
                        prev.map((drawing) =>
                          drawing.id === selectedDrawing.id
                            ? {
                                ...drawing,
                                settings: { ...drawing.settings, label: e.target.value },
                              }
                            : drawing
                        )
                      )
                    }
                    className="rounded-xl border border-[#bfdbfe] px-3 py-2 outline-none focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1">
                    Line color
                    <input
                      type="color"
                      value={selectedDrawing.settings?.color ?? "#2962ff"}
                      onChange={(e) =>
                        setDrawings((prev) =>
                          prev.map((drawing) =>
                            drawing.id === selectedDrawing.id
                              ? {
                                  ...drawing,
                                  settings: { ...drawing.settings, color: e.target.value },
                                }
                              : drawing
                          )
                        )
                      }
                      className="h-9 w-full rounded-xl border border-[#bfdbfe] bg-white p-1"
                    />
                  </label>
                  {selectedDrawing.kind === "rectangle" ? (
                    <label className="grid gap-1">
                      Fill color
                      <input
                        type="color"
                        value={selectedDrawing.settings?.fillColor ?? selectedDrawing.settings?.color ?? "#2962ff"}
                        onChange={(e) =>
                          setDrawings((prev) =>
                            prev.map((drawing) =>
                              drawing.id === selectedDrawing.id
                                ? {
                                    ...drawing,
                                    settings: { ...drawing.settings, fillColor: e.target.value },
                                  }
                                : drawing
                            )
                          )
                        }
                        className="h-9 w-full rounded-xl border border-[#bfdbfe] bg-white p-1"
                      />
                    </label>
                  ) : null}
                </div>
                <label className="grid gap-1">
                  Line width
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={clampDrawingLineWidth(selectedDrawing.settings?.lineWidth)}
                    onChange={(e) =>
                      setDrawings((prev) =>
                        prev.map((drawing) =>
                          drawing.id === selectedDrawing.id
                            ? {
                                ...drawing,
                                settings: {
                                  ...drawing.settings,
                                  lineWidth: clampDrawingLineWidth(e.target.value),
                                },
                              }
                            : drawing
                        )
                      )
                    }
                    className="rounded-xl border border-[#bfdbfe] px-3 py-2 outline-none focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
                  />
                </label>
              </div>
            </div>
          ) : null}

          {appliedStudies?.length ? (
            <div className="absolute left-16 top-12 z-[30] flex max-w-[320px] flex-col gap-1 text-[11px]">
              {appliedStudies.map((study) => (
                <div
                  key={study.id}
                  className={cn(
                    "group flex items-center gap-2 rounded-full border border-transparent px-2 py-1.5 transition-all duration-200 hover:border-[#bfdbfe]",
                    study.visible ? "text-[#0f172a]" : "text-[#8a94a6]"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onToggleStudy?.(study.id, !study.visible)}
                    className={cn(
                      "font-semibold transition-transform duration-200 group-hover:scale-110",
                      study.visible ? "text-[#2962ff]" : "text-[#94a3b8]"
                    )}
                    title={study.visible ? "Hide" : "Show"}
                  >
                    {study.visible ? "◉" : "○"}
                  </button>
                  <span className="truncate">
                    {study.label}
                    {study.kind === "strategy" ? " Strategy" : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenStudySettings?.(study.id)}
                    className="ml-auto inline-flex size-5 items-center justify-center rounded-full text-[#64748b] opacity-0 transition-all duration-200 hover:bg-[#eff6ff] hover:text-[#1d4ed8] group-hover:opacity-100"
                    title="Settings"
                    aria-label={`Open ${study.label} settings`}
                  >
                    <Settings className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStudyCode?.(study.id)}
                    className="inline-flex size-5 items-center justify-center rounded-full text-[#64748b] opacity-0 transition-all duration-200 hover:bg-[#eff6ff] hover:text-[#1d4ed8] group-hover:opacity-100"
                    title="Open code"
                    aria-label={`Open ${study.label} code`}
                  >
                    <Braces className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveStudy?.(study.id)}
                    className="inline-flex size-5 items-center justify-center rounded-full text-[#64748b] opacity-0 transition-all duration-200 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                    title="Remove"
                    aria-label={`Remove ${study.label}`}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <canvas
            ref={backtestCanvasRef}
            className="pointer-events-none absolute inset-0 z-[4]"
            aria-hidden
          />
          <canvas
            ref={drawingCanvasRef}
            className={cn(
              "absolute inset-0 z-[20] h-full w-full touch-none",
              drawingTool !== "pan"
                ? "pointer-events-auto cursor-crosshair"
                : "pointer-events-none"
            )}
            aria-hidden
            onPointerDown={onDrawingPointerDown}
            onPointerMove={onDrawingPointerMove}
            onPointerUp={onDrawingPointerUp}
            onPointerCancel={onDrawingPointerUp}
          />
        </div>
      </div>

      {errorMsg && status === "ready" ? (
        <p className="shrink-0 px-3 py-1 text-[11px] text-amber-700">{errorMsg}</p>
      ) : null}
    </div>
  );
}
