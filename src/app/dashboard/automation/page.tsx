"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type StrategyOption = {
  id: string;
  name: string;
  source?: { status?: string; kind?: string };
  definition?: {
    symbol?: string;
    timeframe?: string;
    engine?: string;
    side?: "long" | "short";
    moduleId?: string;
    moduleParams?: Record<string, unknown>;
    risk?: {
      stopLossPct?: number;
      takeProfitPct?: number;
      riskRewardMin?: number;
    };
  };
  pineScript?: string;
};

type ModuleInput = {
  key: string;
  label: string;
  type: "number" | "boolean" | "text";
  defaultValue: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  group?: string;
  help?: string;
};

type StrategyModuleOption = {
  id: string;
  label: string;
  description?: string;
  inputs?: ModuleInput[];
};

type ExecutionSession = {
  id: string;
  strategyId: string;
  symbol: string;
  status: "running" | "stopped";
  paper?: boolean;
  updatedAt?: string;
};

type Trade = {
  id: string;
  strategyId?: string;
  symbol: string;
  side: string;
  status: string;
  paper?: boolean;
  entryPrice: number;
  exitPrice?: number;
  qty: number;
  pnl?: number;
  openedAt?: string;
  closedAt?: string;
};

const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
const AUTOMATION_SYMBOLS = ["BTCUSD", "SOLUSD", "HUSD"] as const;
const DEFAULT_PINE_MODULE_ID = "liq_grab_long_simple";
const DEFAULT_PINE_SOURCE = `//@version=5
strategy("Liq grab long (simple)", overlay=true, process_orders_on_close=true)

// This source is saved as reference. The app executes the matching TypeScript module.
// Configure the Pine-style inputs below, then click Start Automation.`;

function formatMoney(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : "-";
}

function moduleDefaults(module?: StrategyModuleOption): Record<string, number | boolean | string> {
  return Object.fromEntries((module?.inputs ?? []).map((input) => [input.key, input.defaultValue]));
}

function toPositiveNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function formatTimeAgo(iso?: string): string {
  if (!iso) return "Never";
  const deltaMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(deltaMs) || deltaMs < 0) return "Just now";
  const sec = Math.floor(deltaMs / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function AutomationDashboardPage() {
  const [strategies, setStrategies] = useState<StrategyOption[]>([]);
  const [modules, setModules] = useState<StrategyModuleOption[]>([]);
  const [strategyId, setStrategyId] = useState("");
  const [strategyName, setStrategyName] = useState("Liq grab long automation");
  const [moduleId, setModuleId] = useState(DEFAULT_PINE_MODULE_ID);
  const [moduleParams, setModuleParams] = useState<Record<string, number | boolean | string>>({});
  const [pineScript, setPineScript] = useState(DEFAULT_PINE_SOURCE);
  const [symbol, setSymbol] = useState<(typeof AUTOMATION_SYMBOLS)[number]>("BTCUSD");
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>(["BTCUSD"]);
  const [interval, setInterval] = useState<(typeof INTERVALS)[number]>("5m");
  const [deployMode, setDeployMode] = useState<"paper" | "live">("paper");
  const [testOrderSide, setTestOrderSide] = useState<"buy" | "sell">("buy");
  const [testOrderSize, setTestOrderSize] = useState(1);
  const [testEmailRecipient, setTestEmailRecipient] = useState("");
  const [stopLossPct, setStopLossPct] = useState(1);
  const [takeProfitPct, setTakeProfitPct] = useState(3);
  const [riskRewardMin, setRiskRewardMin] = useState(3);
  const [hasDeltaKeys, setHasDeltaKeys] = useState(false);
  const [sessions, setSessions] = useState<ExecutionSession[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [tradeModeFilter, setTradeModeFilter] = useState<"all" | "paper" | "live">("all");
  const [tradesLastRefreshAt, setTradesLastRefreshAt] = useState<string | null>(null);
  const [refreshingTrades, setRefreshingTrades] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedStrategy = strategies.find((strategy) => strategy.id === strategyId);
  const selectedModule = modules.find((module) => module.id === moduleId);
  const blocked = selectedStrategy?.source?.status === "needs_review";
  const runningSessions = sessions.filter((session) => session.strategyId === strategyId && session.status === "running");
  const inputGroups = useMemo(() => {
    const groups = new Map<string, ModuleInput[]>();
    for (const input of selectedModule?.inputs ?? []) {
      const group = input.group ?? "Inputs";
      groups.set(group, [...(groups.get(group) ?? []), input]);
    }
    return Array.from(groups.entries());
  }, [selectedModule]);
  const productMapped = selectedSymbols.length > 0;
  const canStartLive = deployMode === "paper" || (hasDeltaKeys && productMapped);
  const tradesQuery = new URLSearchParams({
    limit: "100",
    ...(strategyId ? { strategyId } : {}),
    ...(!strategyId ? { symbol } : {}),
  }).toString();

  const readinessChecks = [
    { label: "Module", ready: Boolean(moduleId) },
    { label: "Symbols", ready: selectedSymbols.length > 0 },
    { label: "API Keys", ready: deployMode === "paper" || hasDeltaKeys },
    { label: "Mode", ready: Boolean(deployMode) },
  ];

  const symbolSessionMap = new Map(runningSessions.map((session) => [session.symbol.toUpperCase(), session]));

  const displayedTrades = useMemo(() => {
    const filtered = trades.filter((trade) => {
      if (tradeModeFilter === "all") return true;
      if (tradeModeFilter === "paper") return trade.paper !== false;
      return trade.paper === false;
    });
    return [...filtered].sort((a, b) => {
      const aTime = new Date(a.closedAt ?? a.openedAt ?? 0).getTime();
      const bTime = new Date(b.closedAt ?? b.openedAt ?? 0).getTime();
      return bTime - aTime;
    });
  }, [tradeModeFilter, trades]);

  const tradeKpis = useMemo(() => {
    const openTrades = displayedTrades.filter((trade) => trade.status === "open").length;
    const closedTrades = displayedTrades.filter((trade) => trade.status !== "open");
    const realizedPnl = closedTrades.reduce((sum, trade) => sum + Number(trade.pnl ?? 0), 0);
    const winning = closedTrades.filter((trade) => Number(trade.pnl ?? 0) > 0).length;
    const winRate = closedTrades.length ? (winning / closedTrades.length) * 100 : 0;
    return {
      openTrades,
      closedTrades: closedTrades.length,
      realizedPnl,
      winRate,
    };
  }, [displayedTrades]);

  async function refreshTrades() {
    setRefreshingTrades(true);
    try {
      const tradesRes = await fetch(`/api/trades?${tradesQuery}`, { credentials: "same-origin" });
      const tradesJson = await tradesRes.json().catch(() => ({}));
      if (!tradesRes.ok) throw new Error(tradesJson.error ?? "Failed to refresh trades");
      setTrades((tradesJson.trades ?? []) as Trade[]);
      setTradesLastRefreshAt(new Date().toISOString());
    } finally {
      setRefreshingTrades(false);
    }
  }

  async function loadWorkspace() {
    const [strategiesRes, modulesRes, sessionsRes, keysRes] = await Promise.all([
      fetch("/api/strategies", { credentials: "same-origin" }),
      fetch("/api/strategies/modules", { credentials: "same-origin" }),
      fetch("/api/execution/session", { credentials: "same-origin" }),
      fetch("/api/api-keys", { credentials: "same-origin" }),
    ]);

    const modulesJson = await modulesRes.json().catch(() => ({}));
    const loadedModules = (modulesJson.modules ?? []) as StrategyModuleOption[];
    setModules(loadedModules);

    const strategiesJson = await strategiesRes.json().catch(() => ({}));
    const loadedStrategies = (strategiesJson.strategies ?? []) as StrategyOption[];
    setStrategies(loadedStrategies);
    const initialStrategy =
      loadedStrategies.find((s) => s.definition?.moduleId === DEFAULT_PINE_MODULE_ID) ??
      loadedStrategies.find((s) => s.source?.status !== "needs_review") ??
      loadedStrategies[0];
    setStrategyId((current) => current || initialStrategy?.id || "");

    const sessionsJson = await sessionsRes.json().catch(() => ({}));
    setSessions((sessionsJson.sessions ?? []) as ExecutionSession[]);

    await refreshTrades();

    const keysJson = await keysRes.json().catch(() => ({}));
    setHasDeltaKeys(Boolean((keysJson.keys ?? []).some((key: { provider?: string }) => key.provider === "delta")));

  }

  useEffect(() => {
    void loadWorkspace().catch((err) => setError(err instanceof Error ? err.message : "Failed to load dashboard"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedStrategy) return;
    setStrategyName(selectedStrategy.name);
    const strategySymbol = (selectedStrategy.definition?.symbol ?? symbol).toUpperCase();
    const normalizedSymbol = AUTOMATION_SYMBOLS.includes(strategySymbol as (typeof AUTOMATION_SYMBOLS)[number])
      ? (strategySymbol as (typeof AUTOMATION_SYMBOLS)[number])
      : "BTCUSD";
    setSymbol(normalizedSymbol);
    setSelectedSymbols([normalizedSymbol]);
    setInterval((selectedStrategy.definition?.timeframe as (typeof INTERVALS)[number]) ?? interval);
    setModuleId(selectedStrategy.definition?.moduleId ?? DEFAULT_PINE_MODULE_ID);
    setModuleParams({
      ...moduleDefaults(selectedModule),
      ...(selectedStrategy.definition?.moduleParams as Record<string, number | boolean | string> | undefined),
    });
    setPineScript(selectedStrategy.pineScript ?? DEFAULT_PINE_SOURCE);
    setStopLossPct((selectedStrategy.definition?.risk?.stopLossPct ?? 0.01) * 100);
    setTakeProfitPct((selectedStrategy.definition?.risk?.takeProfitPct ?? 0.03) * 100);
    setRiskRewardMin(selectedStrategy.definition?.risk?.riskRewardMin ?? 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strategyId]);

  useEffect(() => {
    setModuleParams((current) => ({ ...moduleDefaults(selectedModule), ...current }));
  }, [selectedModule]);

  useEffect(() => {
    const id = window.setInterval(() => {
      void refreshTrades().catch(() => {});
    }, 8000);
    return () => window.clearInterval(id);
  }, [tradesQuery]);

  function updateModuleParam(input: ModuleInput, raw: string | boolean) {
    setModuleParams((current) => ({
      ...current,
      [input.key]: input.type === "number" ? Number(raw) : raw,
    }));
  }

  function toggleDeploySymbol(nextSymbol: string, checked: boolean) {
    setSelectedSymbols((current) => {
      if (checked) return current.includes(nextSymbol) ? current : [...current, nextSymbol];
      const next = current.filter((value) => value !== nextSymbol);
      return next.length ? next : [symbol];
    });
  }

  async function saveConfiguredStrategy(options?: { forceCreate?: boolean }): Promise<string> {
    const definition = {
      symbol,
      timeframe: interval,
      side: "long" as const,
      engine: "module" as const,
      moduleId,
      moduleParams,
      risk: {
        stopLossPct: toPositiveNumber(stopLossPct, 1) / 100,
        takeProfitPct: toPositiveNumber(takeProfitPct, 3) / 100,
        riskRewardMin: toPositiveNumber(riskRewardMin, 3),
      },
    };
    const payload = {
      name: strategyName.trim() || "Liq grab long automation",
      description: "Direct Delta automation configured from Pine-style inputs.",
      definition,
      source: {
        kind: "pine",
        code: pineScript,
        status: "executable",
        version: 1,
        validationErrors: [],
      },
      pineScript,
      isActive: true,
    };
    const forceCreate = options?.forceCreate === true;
    const targetStrategyId = forceCreate ? "" : strategyId;
    const url = targetStrategyId ? `/api/strategies/${encodeURIComponent(targetStrategyId)}` : "/api/strategies";
    const res = await fetch(url, {
      method: targetStrategyId ? "PATCH" : "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "Failed to save strategy configuration");
    const savedId = json.strategy?.id ?? targetStrategyId;
    setStrategyId(savedId);
    return savedId;
  }

  async function saveConfiguration() {
    if (blocked) return;
    setBusy("save-strategy");
    setError(null);
    setMessage(null);
    try {
      await saveConfiguredStrategy();
      setMessage("Automation configuration saved.");
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(null);
    }
  }

  async function saveAsNewConfiguration() {
    if (blocked) return;
    setBusy("save-as-new");
    setError(null);
    setMessage(null);
    try {
      await saveConfiguredStrategy({ forceCreate: true });
      setMessage("New strategy configuration saved.");
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save as new failed");
    } finally {
      setBusy(null);
    }
  }

  async function deployStrategy() {
    if (blocked) return;
    if (deployMode === "live" && !hasDeltaKeys) {
      setError("Add Delta API keys before live deployment.");
      return;
    }
    if (!canStartLive) {
      setError("Complete the automation checklist before starting live orders.");
      return;
    }
    setBusy("deploy");
    setError(null);
    setMessage(null);
    try {
      const savedStrategyId = await saveConfiguredStrategy();
      const targetSymbols = Array.from(new Set(selectedSymbols.map((value) => value.toUpperCase()))).filter(Boolean);
      const confirmed = window.confirm(
        `Start ${deployMode === "paper" ? "PAPER" : "LIVE"} automation for ${targetSymbols.join(", ")}?`
      );
      if (!confirmed) return;
      for (const targetSymbol of targetSymbols) {
        const res = await fetch("/api/execution/session", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ strategyId: savedStrategyId, symbol: targetSymbol, paper: deployMode === "paper" }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? `Deploy failed for ${targetSymbol}`);
      }
      setMessage(
        `${deployMode === "paper" ? "Paper" : "Live"} automation started on ${targetSymbols.join(", ")}.`
      );
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Start automation failed");
    } finally {
      setBusy(null);
    }
  }

  async function startSingleSymbol(targetSymbol: string) {
    if (blocked) return;
    if (deployMode === "live" && !hasDeltaKeys) {
      setError("Add Delta API keys before live deployment.");
      return;
    }
    setBusy(`start:${targetSymbol}`);
    setError(null);
    setMessage(null);
    try {
      const confirmed = window.confirm(
        `Start ${deployMode === "paper" ? "PAPER" : "LIVE"} automation for ${targetSymbol}?`
      );
      if (!confirmed) return;
      const savedStrategyId = await saveConfiguredStrategy();
      const res = await fetch("/api/execution/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategyId: savedStrategyId, symbol: targetSymbol, paper: deployMode === "paper" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Start failed for ${targetSymbol}`);
      setMessage(`${targetSymbol} started in ${deployMode === "paper" ? "paper" : "live"} mode.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Start failed for ${targetSymbol}`);
    } finally {
      setBusy(null);
    }
  }

  async function placeTestOrder() {
    const size = toPositiveNumber(testOrderSize, 1);
    const ok = window.confirm(
      `This will place a REAL Delta ${testOrderSide.toUpperCase()} market order for ${size} ${symbol}. Continue?`
    );
    if (!ok) return;

    setBusy("test-order");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/execution/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_type: "market_order", symbol, side: testOrderSide, size }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Test order failed");
      setMessage(`Delta test order placed at approx ${formatMoney(json.order?.price)}. Broker order: ${json.order?.brokerOrderId ?? "pending"}.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test order failed");
    } finally {
      setBusy(null);
    }
  }

  async function stopStrategy() {
    if (!strategyId) return;
    setBusy("stop");
    setError(null);
    try {
      const targetSymbols = runningSessions.length
        ? runningSessions.map((session) => session.symbol)
        : selectedSymbols;
      if (targetSymbols.length) {
        for (const targetSymbol of targetSymbols) {
          const res = await fetch(
            `/api/execution/session?strategyId=${encodeURIComponent(strategyId)}&symbol=${encodeURIComponent(targetSymbol)}`,
            {
              method: "DELETE",
              credentials: "same-origin",
            }
          );
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error ?? `Stop failed for ${targetSymbol}`);
        }
      } else {
        const res = await fetch(`/api/execution/session?strategyId=${encodeURIComponent(strategyId)}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "Stop failed");
      }
      setMessage("Automation stopped for selected symbols.");
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stop failed");
    } finally {
      setBusy(null);
    }
  }

  async function stopSingleSymbol(targetSymbol: string) {
    if (!strategyId) return;
    setBusy(`stop:${targetSymbol}`);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/execution/session?strategyId=${encodeURIComponent(strategyId)}&symbol=${encodeURIComponent(targetSymbol)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Stop failed for ${targetSymbol}`);
      setMessage(`${targetSymbol} stopped.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Stop failed for ${targetSymbol}`);
    } finally {
      setBusy(null);
    }
  }

  async function sendTestEmail() {
    setBusy("test-email");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/alerts/trade-settings/test", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: testEmailRecipient.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Test email failed");
      setMessage("Test email sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test email failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-[#f8faff] p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Automation Dashboard</h1>
        <p className="text-sm text-slate-600">
          Configure your Pine-style strategy, click Start Automation, and let the app run direct Delta execution.
        </p>
      </div>

      {message ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">
          <p className="font-semibold">Action completed</p>
          <p>{message}</p>
          <p className="mt-1 text-xs text-emerald-700/80">Next: review symbol status cards and realtime trades below.</p>
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600">
          <p className="font-semibold">Action failed</p>
          <p>{error}</p>
          <p className="mt-1 text-xs text-red-600/80">Try: save configuration, confirm keys/symbols, then retry.</p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="text-base">1. Pine strategy configuration</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 pt-5">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <label className="grid min-w-0 gap-1 text-sm md:col-span-2">
                Strategy profile
                <select
                  value={strategyId}
                  onChange={(e) => setStrategyId(e.target.value)}
                  className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2"
                >
                  <option value="">Create new configured automation</option>
                  {strategies.map((strategy) => (
                    <option key={strategy.id} value={strategy.id}>
                      {strategy.name} {strategy.source?.status === "needs_review" ? "(needs review)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm md:col-span-2">
                Automation name
                <input
                  value={strategyName}
                  onChange={(e) => setStrategyName(e.target.value)}
                  className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2"
                />
              </label>
              <label className="grid min-w-0 gap-1 text-sm md:col-span-2">
                Executable strategy module
                <select
                  value={moduleId}
                  onChange={(e) => {
                    const nextModuleId = e.target.value;
                    const nextModule = modules.find((module) => module.id === nextModuleId);
                    setModuleId(nextModuleId);
                    setModuleParams(moduleDefaults(nextModule));
                  }}
                  className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2"
                >
                  {modules.map((module) => (
                    <option key={module.id} value={module.id}>
                      {module.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">
                Symbol
                <select
                  value={symbol}
                  onChange={(e) => {
                    const next = e.target.value as (typeof AUTOMATION_SYMBOLS)[number];
                    setSymbol(next);
                    setSelectedSymbols((current) => (current.includes(next) ? current : [next, ...current]));
                  }}
                  className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2"
                >
                  {AUTOMATION_SYMBOLS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">
                Timeframe
                <select
                  value={interval}
                  onChange={(e) => setInterval(e.target.value as (typeof INTERVALS)[number])}
                  className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2"
                >
                  {INTERVALS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid min-w-0 gap-1 text-sm md:col-span-2 xl:col-span-4">
                Deploy symbols (multi-select)
                <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  {AUTOMATION_SYMBOLS.map((item) => (
                    <label
                      key={item}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                        selectedSymbols.includes(item)
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSymbols.includes(item)}
                        onChange={(e) => toggleDeploySymbol(item, e.target.checked)}
                        className="size-3.5 accent-blue-600"
                      />
                      {item}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            {inputGroups.length ? (
              <div className="grid gap-4">
                {inputGroups.map(([group, inputs]) => (
                  <div key={group} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <p className="mb-3 text-sm font-medium text-slate-800">{group}</p>
                    <div className="grid gap-3 md:grid-cols-2">
                      {inputs.map((input) =>
                        input.type === "boolean" ? (
                          <label key={input.key} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={Boolean(moduleParams[input.key] ?? input.defaultValue)}
                              onChange={(e) => updateModuleParam(input, e.target.checked)}
                            />
                            {input.label}
                          </label>
                        ) : (
                          <label key={input.key} className="grid gap-1 text-sm">
                            {input.label}
                            <input
                              type={input.type === "number" ? "number" : "text"}
                              value={String(moduleParams[input.key] ?? input.defaultValue)}
                              min={input.min}
                              max={input.max}
                              step={input.step}
                              onChange={(e) => updateModuleParam(input, e.target.value)}
                              className="rounded-md border border-input bg-background px-3 py-2"
                            />
                            {input.help ? <span className="text-xs text-muted-foreground">{input.help}</span> : null}
                          </label>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="grid gap-3 md:grid-cols-3">
              <label className="grid gap-1 text-sm">
                Stop loss fallback %
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={stopLossPct}
                  onChange={(e) => setStopLossPct(Number(e.target.value))}
                  className="rounded-md border border-input bg-background px-3 py-2"
                />
              </label>
              <label className="grid gap-1 text-sm">
                Take profit fallback %
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={takeProfitPct}
                  onChange={(e) => setTakeProfitPct(Number(e.target.value))}
                  className="rounded-md border border-input bg-background px-3 py-2"
                />
              </label>
              <label className="grid gap-1 text-sm">
                Risk reward minimum
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={riskRewardMin}
                  onChange={(e) => setRiskRewardMin(Number(e.target.value))}
                  className="rounded-md border border-input bg-background px-3 py-2"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={() => void saveConfiguration()} disabled={busy === "save-strategy" || blocked || !moduleId}>
                {busy === "save-strategy" ? "Saving…" : "Save configuration"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void saveAsNewConfiguration()}
                disabled={busy === "save-as-new" || blocked || !moduleId}
              >
                {busy === "save-as-new" ? "Saving copy…" : "Save as new configuration"}
              </Button>
              {selectedStrategy ? (
                <span className="text-xs text-muted-foreground">
                  {selectedStrategy.source?.kind ?? "legacy"} · {selectedStrategy.definition?.engine ?? "rules"}
                </span>
              ) : null}
            </div>
            {blocked ? (
              <p className="text-sm text-amber-500">This strategy needs review before save or deployment.</p>
            ) : null}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 shadow-sm lg:sticky lg:top-4 lg:self-start">
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="text-base">2. Start automation</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 pt-5 text-sm">
            <div className="sticky top-0 z-10 -mx-1 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 backdrop-blur">
              <Button
                type="button"
                variant="outline"
                onClick={() => void saveConfiguration()}
                disabled={busy === "save-strategy" || blocked || !moduleId}
              >
                {busy === "save-strategy" ? "Saving…" : "1) Save"}
              </Button>
              <Button
                type="button"
                onClick={() => void deployStrategy()}
                disabled={busy === "deploy" || blocked || !moduleId || !canStartLive}
                className="bg-blue-600 text-white hover:bg-blue-700"
              >
                {busy === "deploy" ? "Starting…" : "2) Start"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void stopStrategy()}
                disabled={busy === "stop" || (!runningSessions.length && !selectedSymbols.length)}
              >
                {busy === "stop" ? "Stopping…" : "3) Stop"}
              </Button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="font-medium">Current status</p>
              <p className="mt-1 text-muted-foreground">
                {runningSessions.length
                  ? `${runningSessions[0].paper === false ? "Live" : "Paper"} running on ${runningSessions
                      .map((session) => session.symbol)
                      .join(", ")}`
                  : "No running automation for selected strategy."}
              </p>
            </div>
            <div className="grid gap-2">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={deployMode === "paper"}
                  onChange={() => setDeployMode("paper")}
                />
                Paper trading (recommended)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={deployMode === "live"}
                  onChange={() => setDeployMode("live")}
                  disabled={!hasDeltaKeys}
                />
                Live Delta orders {!hasDeltaKeys ? "(add Delta keys first)" : ""}
              </label>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="font-medium">Readiness</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {readinessChecks.map((item) => (
                  <span
                    key={item.label}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium",
                      item.ready
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-amber-200 bg-amber-50 text-amber-700"
                    )}
                  >
                    {item.label}: {item.ready ? "Ready" : "Missing"}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Live mode requires keys + symbol feed. Product mapping should exist for selected symbols.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="font-medium">Per-symbol status</p>
              <div className="mt-3 grid gap-2">
                {selectedSymbols.map((selectedSymbol) => {
                  const session = symbolSessionMap.get(selectedSymbol.toUpperCase());
                  const isRunning = session?.status === "running";
                  return (
                    <div key={selectedSymbol} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{selectedSymbol}</p>
                          <p className="text-xs text-muted-foreground">
                            {isRunning ? (session?.paper === false ? "Live" : "Paper") : "Stopped"} · Updated{" "}
                            {formatTimeAgo(session?.updatedAt?.toString())}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-medium",
                              isRunning ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                            )}
                          >
                            {isRunning ? "Running" : "Stopped"}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void stopSingleSymbol(selectedSymbol)}
                            disabled={!isRunning || busy === `stop:${selectedSymbol}`}
                          >
                            {busy === `stop:${selectedSymbol}` ? "Stopping…" : "Stop"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void startSingleSymbol(selectedSymbol)}
                            disabled={busy === `start:${selectedSymbol}` || (deployMode === "live" && !hasDeltaKeys)}
                          >
                            {busy === `start:${selectedSymbol}` ? "Starting…" : "Restart"}
                          </Button>
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">No recent symbol-specific errors reported.</p>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="font-medium">Delta API keys</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {hasDeltaKeys
                  ? "Delta env keys detected. Live orders and test orders can use the server env credentials."
                  : "Add DELTA_API_KEY and DELTA_API_SECRET in .env.local, then restart the dev server."}
              </p>
              <code className="mt-3 block rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                DELTA_API_KEY / DELTA_API_SECRET
              </code>
              <label className="mt-3 grid gap-1 text-xs text-muted-foreground">
                Test email recipient (optional)
                <input
                  type="email"
                  value={testEmailRecipient}
                  onChange={(e) => setTestEmailRecipient(e.target.value)}
                  placeholder="msm76441@gmail.com"
                  className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>
              <div className="mt-3">
                <Button type="button" variant="outline" onClick={() => void sendTestEmail()} disabled={busy === "test-email"}>
                  {busy === "test-email" ? "Sending email…" : "Send Test Email"}
                </Button>
              </div>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
              <p className="font-medium text-amber-700">Test Delta connection with a real order</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Sends one small market order at the current Delta price. Use minimum size and only after confirming the symbol.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1">
                  Side
                  <select
                    value={testOrderSide}
                    onChange={(e) => setTestOrderSide(e.target.value as "buy" | "sell")}
                    className="w-full rounded-md border border-input bg-background px-3 py-2"
                  >
                    <option value="buy">Buy</option>
                    <option value="sell">Sell</option>
                  </select>
                </label>
                <label className="grid min-w-0 gap-1">
                  Size
                  <input
                    type="number"
                    min="0.00000001"
                    step="1"
                    value={testOrderSize}
                    onChange={(e) => setTestOrderSize(Number(e.target.value))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2"
                  />
                </label>
                <div className="sm:col-span-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void placeTestOrder()}
                    disabled={busy === "test-order" || !symbol}
                    className="w-full border-amber-500/40 text-amber-700 hover:bg-amber-500/10"
                  >
                    {busy === "test-order" ? "Placing…" : "Place Test Order"}
                  </Button>
                </div>
              </div>
              {!hasDeltaKeys ? <p className="mt-2 text-xs text-amber-700">Add Delta API keys before testing live orders.</p> : null}
            </div>
            {!selectedSymbols.length ? (
              <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-muted-foreground">
                Select at least one symbol, save configuration, then click Start.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6">
        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="text-base">3. Realtime algo trades</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto pt-5">
            <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-xs text-muted-foreground">Open</p>
                <p className="text-sm font-semibold">{tradeKpis.openTrades}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-xs text-muted-foreground">Closed</p>
                <p className="text-sm font-semibold">{tradeKpis.closedTrades}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-xs text-muted-foreground">Win rate</p>
                <p className="text-sm font-semibold">{tradeKpis.winRate.toFixed(1)}%</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-xs text-muted-foreground">Realized PnL</p>
                <p className="text-sm font-semibold">{formatMoney(tradeKpis.realizedPnl)}</p>
              </div>
            </div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Mode</span>
                <select
                  value={tradeModeFilter}
                  onChange={(e) => setTradeModeFilter(e.target.value as "all" | "paper" | "live")}
                  className="rounded-md border border-input bg-background px-2 py-1 text-xs"
                >
                  <option value="all">All</option>
                  <option value="paper">Paper</option>
                  <option value="live">Live</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Last refresh: {formatTimeAgo(tradesLastRefreshAt ?? undefined)}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => void refreshTrades()} disabled={refreshingTrades}>
                  {refreshingTrades ? "Refreshing…" : "Refresh"}
                </Button>
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="py-2 pr-4">Symbol</th>
                  <th className="pr-4">Side</th>
                  <th className="pr-4">Mode</th>
                  <th className="pr-4">Status</th>
                  <th className="pr-4">Entry</th>
                  <th className="pr-4">PnL</th>
                </tr>
              </thead>
              <tbody>
                {displayedTrades.map((trade) => (
                  <tr key={trade.id} className="border-b border-border/60">
                    <td className="py-2 pr-4">{trade.symbol}</td>
                    <td className="pr-4">{trade.side}</td>
                    <td className="pr-4">{trade.paper === false ? "Live" : "Paper"}</td>
                    <td className="pr-4">{trade.status}</td>
                    <td className="pr-4">{formatMoney(trade.entryPrice)}</td>
                    <td className="pr-4">{trade.pnl == null ? "-" : formatMoney(trade.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!displayedTrades.length ? (
              <p className="py-4 text-muted-foreground">
                No trades in this filter yet. Save config + start at least one symbol to see live updates.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
