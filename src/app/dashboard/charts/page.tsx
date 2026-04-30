"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LiveChart, type AppliedChartStudy } from "@/components/dashboard/live-chart";
import { ChartSymbolSidebar } from "@/components/dashboard/chart-symbol-sidebar";
import {
  CHART_SYMBOL_CATALOG,
  CHART_WATCHLIST,
  formatWatchlistLabel,
  type ChartSymbolCatalogItem,
} from "@/lib/constants/chart-watchlist";
import type { BacktestChartOverlay, BacktestChartTrade } from "@/lib/chart/backtest-chart-overlays";
import type { BinanceSpotInterval, SpotKlineBar } from "@/lib/market/binance-public";
import { cn } from "@/lib/utils";

type StrategyOption = {
  id: string;
  name: string;
  definition: Record<string, unknown>;
  source?: { status?: string; kind?: string; code?: string };
};

type ModuleMeta = { id: string; label: string; description?: string };

type BacktestResult = {
  winRate: number;
  profitFactor: number;
  maxDrawdownPct: number;
  totalReturnPct: number;
  trades: number;
  equityCurve: { t: number; equity: number }[];
  tradeLogs: (BacktestChartTrade & {
    entryIdx: number;
    exitIdx: number;
    qty: number;
    durationBars: number;
  })[];
};

type BacktestCandle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
};

type StrategyRiskSettings = {
  stopLossPct: number;
  takeProfitPct: number;
  riskRewardMin: number;
  minVolume: number;
};

type LiqGrabSettings = {
  minRedBodyPct: number;
  minGreenBodyPct: number;
  rrMultiple: number;
  useEmaTrend: boolean;
  trendEmaLen: number;
  minSweepTicks: number;
  cooldownBars: number;
  useObFilter: boolean;
  swingLenOb: number;
  obTfInput: string;
  invalidateBelowOb: boolean;
  showObZone: boolean;
};

type StrategyEditorTab = "code" | "inputs" | "compiled";
type SymbolSearchTab = "All" | "Favorites" | ChartSymbolCatalogItem["category"];

const DEFAULT_LIQ_GRAB_SETTINGS: LiqGrabSettings = {
  minRedBodyPct: 0,
  minGreenBodyPct: 0,
  rrMultiple: 3,
  useEmaTrend: false,
  trendEmaLen: 200,
  minSweepTicks: 0,
  cooldownBars: 0,
  useObFilter: false,
  swingLenOb: 10,
  obTfInput: "60",
  invalidateBelowOb: true,
  showObZone: true,
};

function moduleSourceCode(module: ModuleMeta | undefined, moduleId: string): string {
  const label = module?.label ?? "Liquidity grab long (simple)";
  return `import { defineStrategy } from "@/lib/strategy-runtime";
import * as ta from "@/lib/strategy-runtime/ta";

export default defineStrategy({
  id: "${moduleId}",
  label: "${label}",
  side: "long",
  inputs: {
    stopLossPct: 1,
    takeProfitPct: 3,
    riskRewardMin: 3,
    minVolume: 0,
  },
  onBar(ctx) {
    const { candles, i } = ctx;
    if (i < 1) return false;

    const prev = candles[i - 1];
    const bar = candles[i];
    const prevRed = prev.c < prev.o;
    const currGreen = bar.c > bar.o;
    const grabbedLiquidity = bar.l < prev.l;

    return prevRed && currGreen && grabbedLiquidity;
  },
});`;
}

function indicatorSourceCode(id: string): string {
  if (id === "ema20") {
    return `import { defineIndicator } from "@/lib/chart/indicator-runtime";

export default defineIndicator({
  id: "ema20",
  label: "EMA 20",
  inputs: {
    length: 20,
    color: "#2962ff",
  },
  plot(ctx) {
    return ctx.ema(ctx.close, ctx.inputs.length);
  },
});`;
  }

  if (id === "volume") {
    return `import { defineIndicator } from "@/lib/chart/indicator-runtime";

export default defineIndicator({
  id: "volume",
  label: "Volume",
  inputs: {
    upColor: "rgba(8, 153, 129, 0.38)",
    downColor: "rgba(242, 54, 69, 0.38)",
  },
  plot(ctx) {
    return ctx.volume;
  },
});`;
  }

  return `// Select a strategy or indicator to edit its source code.`;
}

function moduleDefinition(moduleId: string): Record<string, unknown> {
  return {
    symbol: "BTCUSDT",
    timeframe: "5m",
    side: "long",
    engine: "module",
    moduleId,
    moduleParams: DEFAULT_LIQ_GRAB_SETTINGS,
    risk: {
      stopLossPct: 0.01,
      takeProfitPct: 0.03,
      riskRewardMin: 3,
    },
    filters: {
      minVolume: 0,
    },
  };
}

export default function ChartsPage() {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [watchlist, setWatchlist] = useState<string[]>([...CHART_WATCHLIST]);
  const [symbolSearchOpen, setSymbolSearchOpen] = useState(false);
  const [interval, setInterval] = useState<BinanceSpotInterval>("5m");
  const [chartBars, setChartBars] = useState<SpotKlineBar[]>([]);
  const [strategies, setStrategies] = useState<StrategyOption[]>([]);
  const [modules, setModules] = useState<ModuleMeta[]>([]);
  const [strategyId, setStrategyId] = useState("");
  const [definitionText, setDefinitionText] = useState("");
  const [strategyCode, setStrategyCode] = useState("");
  const [editorTab, setEditorTab] = useState<StrategyEditorTab>("code");
  const [definitionError, setDefinitionError] = useState<string | null>(null);
  const [, setLoadingStrategies] = useState(true);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [showMarkers, setShowMarkers] = useState(true);
  const [reportDrawerOpen, setReportDrawerOpen] = useState(true);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [indicatorDialogOpen, setIndicatorDialogOpen] = useState(false);
  const [settingsStudyId, setSettingsStudyId] = useState<string | null>(null);
  const [appliedStudies, setAppliedStudies] = useState<AppliedChartStudy[]>([]);
  const [backtestMonths, setBacktestMonths] = useState(6);
  const [backtestCandleCount, setBacktestCandleCount] = useState<number | null>(null);
  const lastAutoRunKeyRef = useRef("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("algo-chart-watchlist");
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      const cleaned = parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
      if (cleaned.length) setWatchlist(cleaned);
    } catch {
      /* ignore stored watchlist errors */
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("algo-chart-watchlist", JSON.stringify(watchlist));
    } catch {
      /* ignore localStorage errors */
    }
  }, [watchlist]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoadingStrategies(true);
      const [res, modulesRes] = await Promise.all([
        fetch("/api/strategies", { credentials: "same-origin" }),
        fetch("/api/strategies/modules", { credentials: "same-origin" }),
      ]);
      const j = await res.json().catch(() => ({}));
      const modulesJson = await modulesRes.json().catch(() => ({}));
      if (cancelled) return;
      const loaded = (j.strategies ?? []) as StrategyOption[];
      const loadedModules = (modulesJson.modules ?? []) as ModuleMeta[];
      setStrategies(loaded);
      setModules(loadedModules);
      const liqModule = loadedModules.find((m) => m.id === "liq_grab_long_simple") ?? loadedModules[0];
      const first = loaded.find((s) => s.source?.status !== "needs_review") ?? loaded[0];
      if (first) {
        setStrategyId(first.id);
        setDefinitionText(JSON.stringify(first.definition, null, 2));
        setStrategyCode(
          first.source?.kind === "typescript" && first.source.code
            ? first.source.code
            : moduleSourceCode(liqModule, liqModule?.id ?? "liq_grab_long_simple")
        );
      } else if (liqModule) {
        setDefinitionText(JSON.stringify(moduleDefinition(liqModule.id), null, 2));
        setStrategyCode(moduleSourceCode(liqModule, liqModule.id));
      }
      setLoadingStrategies(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedStrategy = strategies.find((s) => s.id === strategyId);
  const blocked = selectedStrategy?.source?.status === "needs_review";
  const hasAppliedStrategy = appliedStudies.some((study) => study.kind === "strategy" && study.visible);

  const overlay: BacktestChartOverlay | null = useMemo(() => {
    if (!result) return null;
    return {
      trades: result.tradeLogs,
      showMarkers,
      showRiskReward: false,
    };
  }, [result, showMarkers]);

  useEffect(() => {
    if (!hasAppliedStrategy || !selectedStrategy || blocked || running) return;

    const autoRunKey = `${selectedStrategy.id}:${symbol}:${interval}:${backtestMonths}`;
    if (lastAutoRunKeyRef.current === autoRunKey) return;
    lastAutoRunKeyRef.current = autoRunKey;

    const timer = window.setTimeout(() => {
      void runBacktest();
    }, 250);

    return () => window.clearTimeout(timer);
    // The auto-run intentionally follows chart/test context changes, not every code edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAppliedStrategy, selectedStrategy?.id, blocked, running, symbol, interval, backtestMonths]);

  function onSelectModule(id: string) {
    setRunError(null);
    setDefinitionError(null);
    setDefinitionText(JSON.stringify(moduleDefinition(id), null, 2));
    setStrategyCode(moduleSourceCode(modules.find((m) => m.id === id), id));
  }

  function toggleStudy(id: string, visible: boolean) {
    setAppliedStudies((prev) =>
      prev.map((study) => (study.id === id ? { ...study, visible } : study))
    );
  }

  function removeStudy(id: string) {
    setAppliedStudies((prev) => prev.filter((study) => study.id !== id));
    if (settingsStudyId === id) setSettingsStudyId(null);
  }

  function updateStudySettings(id: string, settings: AppliedChartStudy["settings"]) {
    setAppliedStudies((prev) =>
      prev.map((study) =>
        study.id === id
          ? {
              ...study,
              settings: { ...study.settings, ...settings },
              label: id === "ema20" && settings?.emaPeriod ? `EMA ${settings.emaPeriod}` : study.label,
            }
          : study
      )
    );
  }

  function applyIndicator(study: AppliedChartStudy) {
    setAppliedStudies((prev) => {
      const existing = prev.find((x) => x.id === study.id);
      if (existing) {
        return prev.map((x) => (x.id === study.id ? { ...x, visible: true } : x));
      }
      return [...prev, { ...study, visible: true }];
    });
  }

  function applyStrategyModule(module: ModuleMeta) {
    onSelectModule(module.id);
    applyIndicator({
      id: `strategy:${module.id}`,
      label: module.label,
      kind: "strategy",
      visible: true,
    });
    setRightDrawerOpen(true);
    setIndicatorDialogOpen(false);
  }

  function openStudyCode(id: string) {
    setEditorTab("code");
    setRightDrawerOpen(true);
    setIndicatorDialogOpen(false);
    setSettingsStudyId(null);

    if (id.startsWith("strategy:")) {
      const moduleId = id.slice("strategy:".length);
      onSelectModule(moduleId);
      return;
    }

    setStrategyCode(indicatorSourceCode(id));
  }

  function readStrategyRiskSettings(): StrategyRiskSettings {
    try {
      const parsed = JSON.parse(definitionText) as {
        risk?: { stopLossPct?: number; takeProfitPct?: number; riskRewardMin?: number };
        filters?: { minVolume?: number };
      };
      return {
        stopLossPct: Number(parsed.risk?.stopLossPct ?? 0.01),
        takeProfitPct: Number(parsed.risk?.takeProfitPct ?? 0.03),
        riskRewardMin: Number(parsed.risk?.riskRewardMin ?? 3),
        minVolume: Number(parsed.filters?.minVolume ?? 0),
      };
    } catch {
      return { stopLossPct: 0.01, takeProfitPct: 0.03, riskRewardMin: 3, minVolume: 0 };
    }
  }

  function updateStrategyRiskSettings(next: StrategyRiskSettings) {
    try {
      const parsed = JSON.parse(definitionText) as Record<string, unknown>;
      const risk = {
        ...((parsed.risk as Record<string, unknown> | undefined) ?? {}),
        stopLossPct: next.stopLossPct,
        takeProfitPct: next.takeProfitPct,
        riskRewardMin: next.riskRewardMin,
      };
      const filters = {
        ...((parsed.filters as Record<string, unknown> | undefined) ?? {}),
        minVolume: next.minVolume,
      };
      setDefinitionText(JSON.stringify({ ...parsed, risk, filters }, null, 2));
      setDefinitionError(null);
    } catch {
      setDefinitionError("Invalid JSON strategy definition.");
    }
  }

  function readLiqGrabSettings(): LiqGrabSettings {
    try {
      const parsed = JSON.parse(definitionText) as { moduleParams?: Partial<LiqGrabSettings> };
      return { ...DEFAULT_LIQ_GRAB_SETTINGS, ...(parsed.moduleParams ?? {}) };
    } catch {
      return DEFAULT_LIQ_GRAB_SETTINGS;
    }
  }

  function updateLiqGrabSettings(next: LiqGrabSettings) {
    try {
      const parsed = JSON.parse(definitionText) as Record<string, unknown>;
      const nextDefinition = {
        ...parsed,
        moduleParams: next,
        risk: {
          ...((parsed.risk as Record<string, unknown> | undefined) ?? {}),
          riskRewardMin: next.rrMultiple,
          takeProfitPct: Math.max(0.0001, next.rrMultiple / 100),
        },
      };
      setDefinitionText(JSON.stringify(nextDefinition, null, 2));
      setDefinitionError(null);
      lastAutoRunKeyRef.current = "";
    } catch {
      setDefinitionError("Invalid JSON strategy definition.");
    }
  }

  function parseDefinition(): Record<string, unknown> | null {
    try {
      const parsed = JSON.parse(definitionText) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setDefinitionError("Strategy definition must be a JSON object.");
        return null;
      }
      setDefinitionError(null);
      return parsed as Record<string, unknown>;
    } catch {
      setDefinitionError("Invalid JSON strategy definition.");
      return null;
    }
  }

  async function runBacktest() {
    setRunError(null);
    if (!selectedStrategy) {
      setRunError("Create or select a strategy first.");
      return;
    }
    if (blocked) {
      setRunError("This strategy is a draft upload. Validate or translate it before backtesting.");
      return;
    }
    const parsedDefinition = parseDefinition();
    if (!parsedDefinition) return;
    const definition = { ...parsedDefinition, symbol, timeframe: interval };

    setRunning(true);
    try {
      const patch = await fetch(`/api/strategies/${selectedStrategy.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          definition,
          source: {
            kind: "typescript",
            code: strategyCode,
            status: "executable",
            version: 1,
            validationErrors: [],
          },
          isActive: true,
        }),
      });
      const patchJson = await patch.json().catch(() => ({}));
      if (!patch.ok) {
        throw new Error(typeof patchJson.error === "string" ? patchJson.error : "Strategy save failed");
      }

      const candlesRes = await fetch(
        `/api/chart/candles?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(
          interval
        )}&monthsBack=${encodeURIComponent(String(backtestMonths))}`,
        { credentials: "same-origin" }
      );
      const candlesJson = await candlesRes.json().catch(() => ({}));
      if (!candlesRes.ok) {
        throw new Error(
          typeof candlesJson.error === "string" ? candlesJson.error : "Historical candles failed"
        );
      }
      const historicalCandles = (candlesJson.candles ?? []) as BacktestCandle[];
      if (historicalCandles.length < 20) {
        throw new Error("Not enough historical candles for this symbol/timeframe.");
      }
      setBacktestCandleCount(historicalCandles.length);

      const res = await fetch("/api/backtests", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          strategyId: selectedStrategy.id,
          candles: historicalCandles,
          commissionPct: 0.0005,
          slippagePct: 0.0002,
          initialEquity: 10000,
          riskPerTradePct: 0.01,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof j.error === "string" ? j.error : "Backtest failed");
      }
      const next = j.backtest?.result as BacktestResult | undefined;
      setResult(next ?? null);
      setReportDrawerOpen(true);
      setStrategies((prev) =>
        prev.map((s) =>
          s.id === selectedStrategy.id
            ? { ...s, definition, source: { kind: "typescript", code: strategyCode, status: "executable" } }
            : s
        )
      );
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "Backtest failed");
    } finally {
      setRunning(false);
    }
  }

  function exportReport() {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chart-backtest-${symbol}-${interval}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function selectSymbol(nextSymbol: string) {
    setSymbol(nextSymbol);
    setWatchlist((prev) => (prev.includes(nextSymbol) ? prev : [nextSymbol, ...prev]));
    setSymbolSearchOpen(false);
  }

  function toggleWatchlistSymbol(nextSymbol: string) {
    setWatchlist((prev) =>
      prev.includes(nextSymbol) ? prev.filter((s) => s !== nextSymbol) : [nextSymbol, ...prev]
    );
  }

  function removeWatchlistSymbol(nextSymbol: string) {
    setWatchlist((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s !== nextSymbol);
      if (nextSymbol === symbol && next[0]) setSymbol(next[0]);
      return next;
    });
  }

  const profitableTrades = result?.tradeLogs.filter((t) => t.pnl >= 0).length ?? 0;
  const totalPnl = result?.tradeLogs.reduce((sum, t) => sum + t.pnl, 0) ?? 0;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-gradient-to-br from-[#f7fbff] via-white to-[#eef5ff] md:flex-row">
      <Link
        href="/dashboard"
        className="absolute left-4 top-4 z-30 rounded-full border border-[#bfdbfe] bg-white/95 px-4 py-2 text-xs font-semibold text-[#1d4ed8] shadow-lg shadow-[#2962ff]/10 backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2962ff] hover:bg-[#eff6ff] hover:shadow-xl"
      >
        Dashboard
      </Link>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col border-[#dbe7ff] md:border-r">
        <div className="min-h-0 flex-1">
          <LiveChart
            symbol={symbol}
            defaultInterval="5m"
            backtestOverlay={overlay}
            appliedStudies={appliedStudies}
            onOpenIndicators={() => setIndicatorDialogOpen(true)}
            onToggleStudy={toggleStudy}
            onOpenStudySettings={setSettingsStudyId}
            onOpenStudyCode={openStudyCode}
            onRemoveStudy={removeStudy}
            onHistoryChange={(bars, iv) => {
              setChartBars(bars);
              setInterval(iv);
            }}
            onIntervalChange={setInterval}
          />
        </div>
        <StrategyReportDrawer
          result={result}
          totalPnl={totalPnl}
          profitableTrades={profitableTrades}
          open={reportDrawerOpen}
          onOpenChange={setReportDrawerOpen}
          rightDrawerOpen={rightDrawerOpen}
          onRightDrawerOpenChange={setRightDrawerOpen}
        />
      </div>

      {rightDrawerOpen ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 z-30 flex justify-end">
          <aside className="pointer-events-auto relative z-10 flex h-full w-full max-w-[440px] shrink-0 flex-col border-l border-[#bfdbfe] bg-gradient-to-b from-white via-[#f8fbff] to-[#edf4ff] shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#dbe7ff] bg-gradient-to-r from-[#eff6ff] via-white to-[#eaf2ff] px-4 py-3 shadow-sm">
              <div>
                <h2 className="text-sm font-semibold text-[#0f172a]">Strategy tester</h2>
                <p className="mt-1 text-xs text-[#64748b]">
                  Build, edit, backtest, and plot trades on {symbol} · {interval}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRightDrawerOpen(false)}
                className="rounded-full border border-[#bfdbfe] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1d4ed8] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2962ff] hover:bg-[#eff6ff] hover:shadow-md"
              >
                Close
              </button>
            </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          <section className="rounded-2xl border border-[#dbe7ff] bg-white/90 p-3 shadow-xl shadow-[#2962ff]/10 backdrop-blur">
            <div className="overflow-hidden rounded-2xl border border-[#dbe7ff] bg-white shadow-sm">
              <div className="flex border-b border-[#dbe7ff] bg-[#f8fbff] px-2">
                <DrawerTab active={editorTab === "code"} onClick={() => setEditorTab("code")}>
                  Code
                </DrawerTab>
                <DrawerTab active={editorTab === "inputs"} onClick={() => setEditorTab("inputs")}>
                  Inputs
                </DrawerTab>
                <DrawerTab active={editorTab === "compiled"} onClick={() => setEditorTab("compiled")}>
                  Compiled JSON
                </DrawerTab>
              </div>

              {editorTab === "code" ? (
                <label className="flex flex-col gap-1 p-2 text-xs text-[#434651]">
                  <textarea
                    value={strategyCode}
                    onChange={(e) => setStrategyCode(e.target.value)}
                    rows={18}
                    spellCheck={false}
                    className="min-h-80 rounded-xl border border-[#1e293b] bg-gradient-to-br from-[#08111f] via-[#0f172a] to-[#172554] px-3 py-2 font-mono text-[11px] leading-relaxed text-[#dbeafe] shadow-inner outline-none transition-all focus:border-[#60a5fa] focus:ring-2 focus:ring-[#2962ff]/30"
                  />
                </label>
              ) : null}

              {editorTab === "inputs" ? (
                <div className="grid gap-3 p-3 text-xs text-[#434651]">
                  <NumberSetting
                    label="Stop loss %"
                    value={readStrategyRiskSettings().stopLossPct * 100}
                    onChange={(v) =>
                      updateStrategyRiskSettings({ ...readStrategyRiskSettings(), stopLossPct: v / 100 })
                    }
                  />
                  <NumberSetting
                    label="Take profit %"
                    value={readStrategyRiskSettings().takeProfitPct * 100}
                    onChange={(v) =>
                      updateStrategyRiskSettings({ ...readStrategyRiskSettings(), takeProfitPct: v / 100 })
                    }
                  />
                  <NumberSetting
                    label="Risk reward min"
                    value={readStrategyRiskSettings().riskRewardMin}
                    onChange={(v) =>
                      updateStrategyRiskSettings({ ...readStrategyRiskSettings(), riskRewardMin: v })
                    }
                  />
                  <NumberSetting
                    label="Min volume"
                    value={readStrategyRiskSettings().minVolume}
                    onChange={(v) =>
                      updateStrategyRiskSettings({ ...readStrategyRiskSettings(), minVolume: v })
                    }
                  />
                </div>
              ) : null}

              {editorTab === "compiled" ? (
                <label className="flex flex-col gap-1 p-2 text-xs text-[#434651]">
                  Internal compiled JSON
                  <textarea
                    value={definitionText}
                    onChange={(e) => {
                      setDefinitionText(e.target.value);
                      setDefinitionError(null);
                    }}
                    rows={13}
                    spellCheck={false}
                    className="min-h-64 rounded-xl border border-[#bfdbfe] bg-[#fbfdff] px-2 py-2 font-mono text-[11px] leading-relaxed text-[#0f172a] outline-none transition-all focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
                  />
                </label>
              ) : null}
            </div>

            <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-2 rounded-2xl border border-[#dbe7ff] bg-gradient-to-r from-[#f8fbff] to-white p-3 shadow-sm">
              <label className="flex flex-col gap-1 text-xs text-[#434651]">
                Backtest history
                <select
                  value={backtestMonths}
                  onChange={(e) => setBacktestMonths(Number(e.target.value))}
                  className="rounded-full border border-[#bfdbfe] bg-white px-3 py-1.5 text-xs text-[#0f172a] shadow-sm outline-none transition-all focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
                >
                  {[1, 3, 6, 12, 24].map((months) => (
                    <option key={months} value={months}>
                      {months} month{months > 1 ? "s" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pb-1 text-right text-[11px] text-[#64748b]">
                <p>Chart: {chartBars.length}</p>
                <p>Test: {backtestCandleCount ?? "—"}</p>
              </div>
            </div>

            {definitionError ? <p className="mt-2 text-xs text-red-600">{definitionError}</p> : null}
            {blocked ? (
              <p className="mt-2 text-xs text-amber-700">
                This upload is source-only. Translate it to executable JSON or a validated module before running.
              </p>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runBacktest()}
                disabled={running || blocked || !strategyId}
                className={cn(
                  "rounded-full bg-gradient-to-r from-[#2962ff] to-[#1d4ed8] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2962ff]/25 transition-all duration-200",
                  "hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#2962ff]/30 disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-45"
                )}
              >
                {running ? "Running…" : "Run backtest"}
              </button>
              <button
                type="button"
                onClick={() => setResult(null)}
                disabled={!result}
                className="rounded-full border border-[#bfdbfe] bg-white px-4 py-2 text-xs font-semibold text-[#475569] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#eff6ff] hover:text-[#1d4ed8] disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-45"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={exportReport}
                disabled={!result}
                className="rounded-full border border-[#bfdbfe] bg-white px-4 py-2 text-xs font-semibold text-[#475569] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#eff6ff] hover:text-[#1d4ed8] disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-45"
              >
                Export
              </button>
            </div>

            {runError ? <p className="mt-2 text-xs text-red-600">{runError}</p> : null}
          </section>

          <section className="rounded-2xl border border-[#dbe7ff] bg-white/90 p-3 shadow-lg shadow-[#2962ff]/5 backdrop-blur">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#787b86]">
                Chart markings
              </h3>
              <span className="text-[11px] text-[#787b86]">{chartBars.length} candles</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-[#434651]">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showMarkers}
                  onChange={(e) => setShowMarkers(e.target.checked)}
                  className="accent-[#2962ff]"
                />
                Entry/exit markers
              </label>
            </div>
          </section>

        </div>
          </aside>
        </div>
      ) : null}
      <IndicatorsDialog
        open={indicatorDialogOpen}
        modules={modules}
        appliedStudies={appliedStudies}
        onClose={() => setIndicatorDialogOpen(false)}
        onApplyIndicator={applyIndicator}
        onApplyStrategy={applyStrategyModule}
      />
      <StudySettingsDialog
        study={appliedStudies.find((study) => study.id === settingsStudyId) ?? null}
        strategyRisk={readStrategyRiskSettings()}
        liqGrabSettings={readLiqGrabSettings()}
        onClose={() => setSettingsStudyId(null)}
        onToggleVisible={toggleStudy}
        onUpdateStudySettings={updateStudySettings}
        onUpdateStrategyRisk={updateStrategyRiskSettings}
        onUpdateLiqGrabSettings={updateLiqGrabSettings}
      />
      <SymbolSearchDialog
        open={symbolSearchOpen}
        selected={symbol}
        watchlist={watchlist}
        onClose={() => setSymbolSearchOpen(false)}
        onSelect={selectSymbol}
        onToggleFavorite={toggleWatchlistSymbol}
      />
      <ChartSymbolSidebar
        symbols={watchlist}
        selected={symbol}
        onSelect={setSymbol}
        onOpenSearch={() => setSymbolSearchOpen(true)}
        onRemoveSymbol={removeWatchlistSymbol}
      />
    </div>
  );
}

function IndicatorsDialog({
  open,
  modules,
  appliedStudies,
  onClose,
  onApplyIndicator,
  onApplyStrategy,
}: {
  open: boolean;
  modules: ModuleMeta[];
  appliedStudies: AppliedChartStudy[];
  onClose: () => void;
  onApplyIndicator: (study: AppliedChartStudy) => void;
  onApplyStrategy: (module: ModuleMeta) => void;
}) {
  if (!open) return null;

  const indicators: AppliedChartStudy[] = [
    { id: "ema20", label: "EMA 20", kind: "indicator", visible: true },
    { id: "volume", label: "Volume", kind: "indicator", visible: true },
  ];

  const isApplied = (id: string) => appliedStudies.some((study) => study.id === id);

  return (
    <div className="absolute inset-0 z-40 flex items-start justify-center bg-[#0f172a]/20 pt-20 backdrop-blur-sm">
      <button
        type="button"
        aria-label="Close indicators dialog"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[72vh] w-[720px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#dbe7ff] bg-white shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
        <div className="flex items-center justify-between border-b border-[#dbe7ff] bg-gradient-to-r from-[#eff6ff] via-white to-[#eaf2ff] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#0f172a]">Indicators, metrics, and strategies</h2>
            <p className="mt-1 text-xs text-[#64748b]">
              Apply indicators to the chart or select a strategy template for backtesting.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-[#64748b] transition-colors hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
          >
            ×
          </button>
        </div>

        <div className="grid min-h-0 grid-cols-1 overflow-hidden md:grid-cols-[220px_1fr]">
          <aside className="border-b border-[#dbe7ff] bg-gradient-to-b from-[#f8fbff] to-white p-3 text-xs md:border-b-0 md:border-r">
            <p className="mb-2 px-2 font-semibold uppercase tracking-wide text-[#787b86]">Personal</p>
            {["Favorites", "My scripts", "Built-ins"].map((item, idx) => (
              <div
                key={item}
                className={cn(
                  "rounded-xl px-2 py-2 transition-colors",
                  idx === 2 ? "bg-[#eff6ff] font-semibold text-[#1d4ed8]" : "text-[#475569] hover:bg-white"
                )}
              >
                {item}
              </div>
            ))}
            <p className="mb-2 mt-5 px-2 font-semibold uppercase tracking-wide text-[#787b86]">Community</p>
            {["Strategies", "Indicators"].map((item) => (
              <div key={item} className="rounded-xl px-2 py-2 text-[#475569] transition-colors hover:bg-white">
                {item}
              </div>
            ))}
          </aside>

          <div className="min-h-0 overflow-y-auto p-4">
            <input
              type="search"
              placeholder="Search"
              className="mb-4 w-full rounded-full border border-[#bfdbfe] bg-[#fbfdff] px-4 py-2 text-sm shadow-sm outline-none transition-all focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
            />

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#787b86]">
                Indicators
              </h3>
              <div className="overflow-hidden rounded-2xl border border-[#dbe7ff] shadow-sm">
                {indicators.map((indicator) => (
                  <IndicatorRow
                    key={indicator.id}
                    name={indicator.label}
                    author="Algo Rooms"
                    applied={isApplied(indicator.id)}
                    onApply={() => onApplyIndicator(indicator)}
                  />
                ))}
              </div>
            </section>

            <section className="mt-5">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#787b86]">
                Strategies
              </h3>
              <div className="overflow-hidden rounded-2xl border border-[#dbe7ff] shadow-sm">
                {modules.map((module) => (
                  <IndicatorRow
                    key={module.id}
                    name={module.label}
                    author="Built-in strategy"
                    description={module.description}
                    applied={isApplied(`strategy:${module.id}`)}
                    onApply={() => onApplyStrategy(module)}
                  />
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function SymbolSearchDialog({
  open,
  selected,
  watchlist,
  onClose,
  onSelect,
  onToggleFavorite,
}: {
  open: boolean;
  selected: string;
  watchlist: string[];
  onClose: () => void;
  onSelect: (symbol: string) => void;
  onToggleFavorite: (symbol: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<SymbolSearchTab>("All");
  if (!open) return null;

  const tabs: SymbolSearchTab[] = ["All", "Favorites", "Major", "Metals", "Layer 1", "DeFi", "Meme", "AI", "Other"];
  const normalizedQuery = query.trim().toLowerCase();
  const rows = CHART_SYMBOL_CATALOG.filter((item) => {
    const inTab =
      tab === "All" ||
      (tab === "Favorites" ? watchlist.includes(item.symbol) : item.category === tab);
    if (!inTab) return false;
    if (!normalizedQuery) return true;
    return (
      item.symbol.toLowerCase().includes(normalizedQuery) ||
      item.base.toLowerCase().includes(normalizedQuery) ||
      item.name.toLowerCase().includes(normalizedQuery)
    );
  });

  return (
    <div className="absolute inset-0 z-50 flex items-start justify-center bg-[#0f172a]/25 pt-16 backdrop-blur-sm">
      <button type="button" aria-label="Close symbol search" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="relative z-10 flex max-h-[76vh] w-[720px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#dbe7ff] bg-white shadow-[0_24px_80px_rgba(15,23,42,0.24)]">
        <div className="flex items-center justify-between border-b border-[#dbe7ff] bg-gradient-to-r from-[#eff6ff] via-white to-[#eaf2ff] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#0f172a]">Symbol search</h2>
            <p className="mt-1 text-xs text-[#64748b]">Search Binance spot markets and add favorites to the watchlist.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-xl leading-none text-[#64748b] transition-colors hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
          >
            ×
          </button>
        </div>

        <div className="border-b border-[#dbe7ff] p-4">
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search BTC, Bitcoin, SOL..."
            className="w-full rounded-full border border-[#bfdbfe] bg-[#fbfdff] px-4 py-2.5 text-sm shadow-sm outline-none transition-all focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
          />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tabs.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-[11px] font-semibold transition-all",
                  tab === item
                    ? "bg-[#2962ff] text-white shadow-md shadow-[#2962ff]/20"
                    : "bg-[#f1f5ff] text-[#475569] hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                )}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-[1] bg-[#f8fbff] text-[11px] uppercase tracking-wide text-[#64748b] shadow-[0_1px_0_#dbe7ff]">
              <tr>
                <th className="w-10 px-4 py-2" />
                <th className="px-2 py-2">Symbol</th>
                <th className="px-2 py-2">Description</th>
                <th className="px-2 py-2 text-right">Type</th>
                <th className="px-4 py-2 text-right">Exchange</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                const favorite = watchlist.includes(item.symbol);
                const active = selected === item.symbol;
                return (
                  <tr
                    key={item.symbol}
                    className={cn(
                      "border-b border-[#eef4ff] transition-colors hover:bg-[#f8fbff]",
                      active && "bg-[#eff6ff]"
                    )}
                  >
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(item.symbol)}
                        className={cn(
                          "text-base transition-transform hover:scale-110",
                          favorite ? "text-[#f59e0b]" : "text-[#cbd5e1] hover:text-[#f59e0b]"
                        )}
                        aria-label={favorite ? "Remove favorite" : "Add favorite"}
                      >
                        ★
                      </button>
                    </td>
                    <td
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelect(item.symbol)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(item.symbol);
                        }
                      }}
                      className="cursor-pointer px-2 py-2 font-semibold text-[#0f172a]"
                    >
                      {formatWatchlistLabel(item.symbol)}
                    </td>
                    <td className="px-2 py-2 text-[#64748b]">{item.name}</td>
                    <td className="px-2 py-2 text-right text-[#64748b]">{item.type}</td>
                    <td className="px-4 py-2 text-right text-[#64748b]">{item.exchange}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748b]">No symbols found.</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StudySettingsDialog({
  study,
  strategyRisk,
  liqGrabSettings,
  onClose,
  onToggleVisible,
  onUpdateStudySettings,
  onUpdateStrategyRisk,
  onUpdateLiqGrabSettings,
}: {
  study: AppliedChartStudy | null;
  strategyRisk: StrategyRiskSettings;
  liqGrabSettings: LiqGrabSettings;
  onClose: () => void;
  onToggleVisible: (id: string, visible: boolean) => void;
  onUpdateStudySettings: (id: string, settings: AppliedChartStudy["settings"]) => void;
  onUpdateStrategyRisk: (next: StrategyRiskSettings) => void;
  onUpdateLiqGrabSettings: (next: LiqGrabSettings) => void;
}) {
  const [activeTab, setActiveTab] = useState<"inputs" | "style" | "visibility">("inputs");
  const [emaPeriod, setEmaPeriod] = useState(study?.settings?.emaPeriod ?? 20);
  const [risk, setRisk] = useState(strategyRisk);
  const [liqGrab, setLiqGrab] = useState(liqGrabSettings);

  useEffect(() => {
    setEmaPeriod(study?.settings?.emaPeriod ?? 20);
    setRisk(strategyRisk);
    setLiqGrab(liqGrabSettings);
    setActiveTab("inputs");
    // Only rehydrate local form state when a different item is opened.
    // While typing, parent-derived objects may be recreated and must not reset inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study?.id]);

  if (!study) return null;
  const currentStudy = study;

  function save() {
    if (currentStudy.kind === "strategy") {
      if (currentStudy.id === "strategy:liq_grab_long_simple") {
        onUpdateLiqGrabSettings(liqGrab);
      } else {
        onUpdateStrategyRisk(risk);
      }
    } else if (currentStudy.id === "ema20") {
      onUpdateStudySettings(currentStudy.id, {
        emaPeriod: Math.max(2, Math.min(500, Math.floor(emaPeriod) || 20)),
      });
    }
    onClose();
  }

  return (
    <div className="absolute inset-0 z-50 flex items-start justify-center bg-[#0f172a]/20 pt-16 backdrop-blur-sm">
      <button type="button" aria-label="Close settings" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="relative z-10 w-[420px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#dbe7ff] bg-white shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
        <div className="flex items-center justify-between border-b border-[#dbe7ff] bg-gradient-to-r from-[#eff6ff] via-white to-[#eaf2ff] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#0f172a]">{study.label}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-[#64748b] transition-colors hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
          >
            ×
          </button>
        </div>

        <div className="flex border-b border-[#dbe7ff] bg-[#f8fbff] px-3">
          <DrawerTab active={activeTab === "inputs"} onClick={() => setActiveTab("inputs")}>
            Inputs
          </DrawerTab>
          <DrawerTab active={activeTab === "style"} onClick={() => setActiveTab("style")}>
            Style
          </DrawerTab>
          <DrawerTab active={activeTab === "visibility"} onClick={() => setActiveTab("visibility")}>
            Visibility
          </DrawerTab>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-4 text-xs text-[#475569]">
          {activeTab === "inputs" ? (
            study.id === "strategy:liq_grab_long_simple" ? (
              <div className="grid gap-5">
                <SettingsSection title="Candle bodies">
                  <NumberSetting
                    label="Min red candle body (% of range)"
                    value={liqGrab.minRedBodyPct}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, minRedBodyPct: v }))}
                  />
                  <NumberSetting
                    label="Min green candle body (% of range)"
                    value={liqGrab.minGreenBodyPct}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, minGreenBodyPct: v }))}
                  />
                </SettingsSection>

                <SettingsSection title="Risk / reward">
                  <NumberSetting
                    label="Take profit (R multiple)"
                    value={liqGrab.rrMultiple}
                    step={0.1}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, rrMultiple: v }))}
                  />
                </SettingsSection>

                <SettingsSection title="Filters">
                  <BooleanSetting
                    label="Long only when close > EMA"
                    checked={liqGrab.useEmaTrend}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, useEmaTrend: v }))}
                  />
                  <NumberSetting
                    label="Trend EMA length"
                    value={liqGrab.trendEmaLen}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, trendEmaLen: Math.max(1, Math.floor(v)) }))}
                  />
                  <NumberSetting
                    label="Min sweep depth (ticks past prior low)"
                    value={liqGrab.minSweepTicks}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, minSweepTicks: Math.max(0, Math.floor(v)) }))}
                  />
                  <NumberSetting
                    label="Min bars between entries"
                    value={liqGrab.cooldownBars}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, cooldownBars: Math.max(0, Math.floor(v)) }))}
                  />
                </SettingsSection>

                <SettingsSection title="Order block (MSS + FVG)">
                  <BooleanSetting
                    label="Require OB retest before long"
                    checked={liqGrab.useObFilter}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, useObFilter: v }))}
                  />
                  <NumberSetting
                    label="MSS swing lookback"
                    value={liqGrab.swingLenOb}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, swingLenOb: Math.max(2, Math.floor(v)) }))}
                  />
                  <TextSetting
                    label="MSS / OB timeframe"
                    value={liqGrab.obTfInput}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, obTfInput: v }))}
                  />
                  <BooleanSetting
                    label="Clear OB if close below OB low"
                    checked={liqGrab.invalidateBelowOb}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, invalidateBelowOb: v }))}
                  />
                  <BooleanSetting
                    label="Highlight active OB zone"
                    checked={liqGrab.showObZone}
                    onChange={(v) => setLiqGrab((s) => ({ ...s, showObZone: v }))}
                  />
                  <p className="text-[11px] text-[#787b86]">
                    OB inputs are saved now. HTF `request.security` OB execution will be handled in the next strategy runtime pass.
                  </p>
                </SettingsSection>
              </div>
            ) : study.kind === "strategy" ? (
              <div className="grid gap-3">
                <NumberSetting label="Stop loss %" value={risk.stopLossPct * 100} onChange={(v) => setRisk((r) => ({ ...r, stopLossPct: v / 100 }))} />
                <NumberSetting label="Take profit %" value={risk.takeProfitPct * 100} onChange={(v) => setRisk((r) => ({ ...r, takeProfitPct: v / 100 }))} />
                <NumberSetting label="Risk reward min" value={risk.riskRewardMin} onChange={(v) => setRisk((r) => ({ ...r, riskRewardMin: v }))} />
                <NumberSetting label="Min volume" value={risk.minVolume} onChange={(v) => setRisk((r) => ({ ...r, minVolume: v }))} />
              </div>
            ) : study.id === "ema20" ? (
              <NumberSetting label="Length" value={emaPeriod} onChange={setEmaPeriod} />
            ) : (
              <p className="text-[#787b86]">No inputs available for this indicator yet.</p>
            )
          ) : activeTab === "style" ? (
            <div className="grid gap-3">
              <div className="flex items-center justify-between">
                <span>Color</span>
                <input type="color" defaultValue={study.kind === "strategy" ? "#089981" : "#2962ff"} />
              </div>
              <p className="text-[#787b86]">
                Style controls are UI-ready; full color persistence can be wired when custom plots are added.
              </p>
            </div>
          ) : (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={study.visible}
                onChange={(e) => onToggleVisible(study.id, e.target.checked)}
                className="accent-[#2962ff]"
              />
              Show on chart
            </label>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#dbe7ff] bg-[#f8fbff] px-4 py-3">
          <button type="button" onClick={onClose} className="rounded-full border border-[#bfdbfe] bg-white px-4 py-2 text-xs font-semibold text-[#475569] transition-all hover:bg-[#eff6ff] hover:text-[#1d4ed8]">
            Cancel
          </button>
          <button type="button" onClick={save} className="rounded-full bg-gradient-to-r from-[#2962ff] to-[#1d4ed8] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2962ff]/25 transition-all hover:-translate-y-0.5 hover:shadow-xl">
            Ok
          </button>
        </div>
      </div>
    </div>
  );
}

function NumberSetting({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(Number.isFinite(value) ? value : 0));

  useEffect(() => {
    setText(String(Number.isFinite(value) ? value : 0));
  }, [value]);

  return (
    <label className="flex items-center justify-between gap-4 rounded-2xl border border-[#dbe7ff] bg-[#f8fbff] px-3 py-2">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (next === "" || next === "-" || next === "." || next === "-.") return;
          const parsed = Number(next);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        onBlur={() => {
          const parsed = Number(text);
          if (!Number.isFinite(parsed)) {
            setText(String(Number.isFinite(value) ? value : 0));
          }
        }}
        className="w-28 rounded-full border border-[#bfdbfe] bg-white px-3 py-1 text-right shadow-sm outline-none transition-all focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
      />
    </label>
  );
}

function BooleanSetting({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-3 rounded-2xl border border-[#dbe7ff] bg-[#f8fbff] px-3 py-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded accent-[#2962ff]"
      />
      <span>{label}</span>
    </label>
  );
}

function TextSetting({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 rounded-2xl border border-[#dbe7ff] bg-[#f8fbff] px-3 py-2">
      <span>{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-28 rounded-full border border-[#bfdbfe] bg-white px-3 py-1 text-right shadow-sm outline-none transition-all focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/20"
      />
    </label>
  );
}

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#787b86]">{title}</h3>
      {children}
    </section>
  );
}

function IndicatorRow({
  name,
  author,
  description,
  applied,
  onApply,
}: {
  name: string;
  author: string;
  description?: string;
  applied: boolean;
  onApply: () => void;
}) {
  return (
    <div className="group flex items-center justify-between gap-4 bg-white px-3 py-3 transition-all duration-200 hover:bg-[#f8fbff]">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#2962ff] transition-transform duration-200 group-hover:scale-125">★</span>
          <p className="truncate text-sm font-medium text-[#0f172a]">{name}</p>
        </div>
        <p className="mt-0.5 truncate text-xs text-[#64748b]">
          {author}
          {description ? ` · ${description}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={onApply}
        className={cn(
          "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200",
          applied
            ? "bg-[#e8f1ff] text-[#2962ff] shadow-sm"
            : "border border-[#bfdbfe] bg-white text-[#475569] hover:-translate-y-0.5 hover:bg-[#eff6ff] hover:text-[#1d4ed8] hover:shadow-md"
        )}
      >
        {applied ? "Applied" : "Apply"}
      </button>
    </div>
  );
}

function StrategyReportDrawer({
  result,
  totalPnl,
  profitableTrades,
  open,
  onOpenChange,
  rightDrawerOpen,
  onRightDrawerOpenChange,
}: {
  result: BacktestResult | null;
  totalPnl: number;
  profitableTrades: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rightDrawerOpen: boolean;
  onRightDrawerOpenChange: (open: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<"report" | "trades">("report");

  return (
    <section className="shrink-0 border-t border-[#dbe7ff] bg-white shadow-[0_-18px_50px_rgba(41,98,255,0.08)]">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        className="flex h-10 w-full items-center justify-between border-b border-[#dbe7ff] bg-gradient-to-r from-[#f8fbff] via-white to-[#eef5ff] px-4 text-left text-xs transition-colors hover:bg-[#eff6ff]"
      >
        <span className="flex items-center gap-2 font-semibold text-[#0f172a]">
          Strategy Report
          {result ? (
            <span className={cn("font-semibold", totalPnl >= 0 ? "text-[#089981]" : "text-[#f23645]")}>
              {totalPnl >= 0 ? "+" : ""}
              {totalPnl.toFixed(2)}
            </span>
          ) : (
            <span className="font-normal text-[#64748b]">Run a backtest to populate report</span>
          )}
        </span>
        <span className="rounded-full bg-white px-2 py-1 text-[#64748b] shadow-sm">{open ? "Hide" : "Show"}</span>
      </button>

      {open ? (
        <div className="h-[285px] min-h-0 overflow-hidden">
          <div className="flex h-10 items-center gap-1 border-b border-[#dbe7ff] bg-white px-3">
            <DrawerTab active={activeTab === "report"} onClick={() => setActiveTab("report")}>
              Strategy Report
            </DrawerTab>
            <DrawerTab active={activeTab === "trades"} onClick={() => setActiveTab("trades")}>
              List of taking trades
              {result ? <span className="ml-1 text-[10px] text-[#787b86]">({result.tradeLogs.length})</span> : null}
            </DrawerTab>
            <button
              type="button"
              onClick={() => onRightDrawerOpenChange(!rightDrawerOpen)}
              className="ml-auto rounded-full border border-[#bfdbfe] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#475569] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#eff6ff] hover:text-[#1d4ed8] hover:shadow-md"
            >
              {rightDrawerOpen ? "Hide builder" : "Open builder"}
            </button>
          </div>

          <div className="h-[calc(285px-2.5rem)] min-h-0 overflow-auto bg-gradient-to-br from-white to-[#f8fbff] p-4">
            {activeTab === "report" ? (
              <StrategyReportTab result={result} totalPnl={totalPnl} profitableTrades={profitableTrades} />
            ) : (
              <TradesTab result={result} />
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function DrawerTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-9 border-b-2 px-3 text-xs font-semibold transition-all duration-200",
        active
          ? "border-[#2962ff] text-[#1d4ed8]"
          : "border-transparent text-[#64748b] hover:text-[#0f172a]"
      )}
    >
      {children}
    </button>
  );
}

function StrategyReportTab({
  result,
  totalPnl,
  profitableTrades,
}: {
  result: BacktestResult | null;
  totalPnl: number;
  profitableTrades: number;
}) {
  if (!result) {
    return (
      <div className="flex h-full items-center justify-center rounded border border-dashed border-[#d1d4dc] bg-[#fafafa] text-sm text-[#787b86]">
        Run a backtest from the right panel to see metrics and equity curve here.
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-3 xl:grid-cols-6">
        <Metric
          label="Total P&L"
          value={`${totalPnl >= 0 ? "+" : ""}${totalPnl.toFixed(2)}`}
          green={totalPnl >= 0}
        />
        <Metric label="Max drawdown" value={`${result.maxDrawdownPct.toFixed(2)}%`} />
        <Metric label="Total trades" value={String(result.trades)} />
        <Metric
          label="Profitable"
          value={`${(result.winRate * 100).toFixed(1)}% (${profitableTrades}/${result.trades})`}
        />
        <Metric label="Profit factor" value={Number(result.profitFactor).toFixed(2)} />
        <Metric
          label="Return"
          value={`${result.totalReturnPct.toFixed(2)}%`}
          green={result.totalReturnPct >= 0}
        />
      </div>

      <div className="mt-4 h-36 rounded-2xl border border-[#dbe7ff] bg-white p-2 shadow-sm">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={result.equityCurve}>
            <CartesianGrid stroke="#eef1f5" />
            <XAxis dataKey="t" hide />
            <YAxis domain={["auto", "auto"]} hide />
            <Tooltip
              formatter={(v) => [
                typeof v === "number" ? v.toFixed(2) : String(v ?? ""),
                "equity",
              ]}
              labelFormatter={(v) => new Date(Number(v) * 1000).toLocaleString()}
            />
            <Line type="monotone" dataKey="equity" stroke="#089981" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function TradesTab({ result }: { result: BacktestResult | null }) {
  if (!result?.tradeLogs.length) {
    return (
      <p className="rounded-2xl border border-dashed border-[#bfdbfe] bg-[#f8fbff] p-4 text-xs text-[#64748b]">
        No backtest trades yet.
      </p>
    );
  }

  return (
    <table className="w-full text-left text-[11px] text-[#475569]">
      <thead className="sticky top-0 bg-[#f8fbff] text-[#64748b] shadow-sm">
        <tr>
          <th className="py-1.5 pr-3">Entry time</th>
          <th className="py-1.5 pr-3">Exit time</th>
          <th className="py-1.5 pr-3">Side</th>
          <th className="py-1.5 pr-3">Entry</th>
          <th className="py-1.5 pr-3">Exit</th>
          <th className="py-1.5 pr-3">P&L</th>
          <th className="py-1.5 pr-3">P&L %</th>
          <th className="py-1.5 pr-3">Reason</th>
          <th className="py-1.5 pr-3">Bars</th>
        </tr>
      </thead>
      <tbody>
        {result.tradeLogs.map((trade, idx) => (
          <tr key={`${trade.entryTime}-${trade.exitTime}-${idx}`} className="border-t border-[#e8f1ff] transition-colors hover:bg-[#f8fbff]">
            <td className="whitespace-nowrap py-1.5 pr-3">
              {new Date(trade.entryTime * 1000).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </td>
            <td className="whitespace-nowrap py-1.5 pr-3">
              {new Date(trade.exitTime * 1000).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </td>
            <td className="py-1.5 pr-3">{trade.side}</td>
            <td className="py-1.5 pr-3">{trade.entry.toFixed(4)}</td>
            <td className="py-1.5 pr-3">{trade.exit.toFixed(4)}</td>
            <td
              className={cn(
                "py-1.5 pr-3 font-semibold",
                trade.pnl >= 0 ? "text-[#089981]" : "text-[#f23645]"
              )}
            >
              {trade.pnl >= 0 ? "+" : ""}
              {trade.pnl.toFixed(2)}
            </td>
            <td className="py-1.5 pr-3">{trade.pnlPct.toFixed(2)}%</td>
            <td className="py-1.5 pr-3 uppercase">{trade.reason}</td>
            <td className="py-1.5 pr-3">{trade.durationBars}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Metric({
  label,
  value,
  green,
}: {
  label: string;
  value: string;
  green?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[#dbe7ff] bg-gradient-to-br from-white to-[#f8fbff] p-3 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:shadow-[#2962ff]/10">
      <p className="text-[11px] text-[#64748b]">{label}</p>
      <p className={cn("mt-1 font-semibold tabular-nums text-[#0f172a]", green && "text-[#089981]")}>
        {value}
      </p>
    </div>
  );
}
