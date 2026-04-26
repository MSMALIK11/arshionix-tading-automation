import type { StrategyDefinition } from "@/lib/strategy/types";
import type { Candle } from "@/lib/strategy/indicators";
import { evaluateEntry } from "@/lib/strategy/evaluate-entry";

export type BacktestTradeLog = {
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

export type BacktestResult = {
  winRate: number;
  profitFactor: number;
  maxDrawdownPct: number;
  totalReturnPct: number;
  trades: number;
  equityCurve: { t: number; equity: number }[];
  tradeLogs: BacktestTradeLog[];
};

export type BacktestParams = {
  candles: Candle[];
  definition: StrategyDefinition;
  commissionPct: number;
  slippagePct: number;
  initialEquity: number;
  /** Fraction of equity allocated as notional cap per trade (default 1%). */
  riskPerTradePct?: number;
};

function moduleParamNumber(def: StrategyDefinition, key: string, fallback: number): number {
  const params = def.moduleParams;
  if (!params || typeof params !== "object") return fallback;
  const n = Number((params as Record<string, unknown>)[key]);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Candle-by-candle simulator: enter on signal, manage intrabar SL/TP using high/low.
 */
export function runBacktest(params: BacktestParams): BacktestResult {
  const {
    candles,
    definition: def,
    commissionPct,
    slippagePct,
    initialEquity,
    riskPerTradePct = 0.01,
  } = params;
  const slip = slippagePct;
  const comm = commissionPct;
  const slPct = def.risk.stopLossPct;
  const tpPct = def.risk.takeProfitPct;

  let equity = initialEquity;
  let peak = equity;
  let maxDd = 0;
  const equityCurve: { t: number; equity: number }[] = [];
  const tradeLogs: BacktestTradeLog[] = [];

  let position: {
    side: "long" | "short";
    entryIdx: number;
    entryPx: number;
    qty: number;
    sl: number;
    tp: number;
  } | null = null;

  let wins = 0;
  let grossProfit = 0;
  let grossLoss = 0;

  for (let i = 1; i < candles.length; i++) {
    const bar = candles[i];

    // Manage open position: check SL/TP within bar (conservative: SL first if both hit)
    if (position) {
      const { side, entryPx, qty, sl, tp } = position;
      let exitPx: number | null = null;
      let reason: "tp" | "sl" | undefined;

      if (side === "long") {
        const hitSl = bar.l <= sl;
        const hitTp = bar.h >= tp;
        if (hitSl && hitTp) {
          exitPx = sl;
          reason = "sl";
        } else if (hitSl) {
          exitPx = sl;
          reason = "sl";
        } else if (hitTp) {
          exitPx = tp;
          reason = "tp";
        }
      } else {
        const hitSl = bar.h >= sl;
        const hitTp = bar.l <= tp;
        if (hitSl && hitTp) {
          exitPx = sl;
          reason = "sl";
        } else if (hitSl) {
          exitPx = sl;
          reason = "sl";
        } else if (hitTp) {
          exitPx = tp;
          reason = "tp";
        }
      }

      if (exitPx !== null && reason) {
        const adjExit = side === "long" ? exitPx * (1 - slip) : exitPx * (1 + slip);
        const pnl =
          side === "long"
            ? (adjExit - entryPx) * qty - adjExit * qty * comm - entryPx * qty * comm
            : (entryPx - adjExit) * qty - adjExit * qty * comm - entryPx * qty * comm;
        const pnlPct = (pnl / (entryPx * qty)) * 100;
        equity += pnl;
        tradeLogs.push({
          entryIdx: position.entryIdx,
          exitIdx: i,
          entryTime: candles[position.entryIdx]?.t ?? bar.t,
          exitTime: bar.t,
          side,
          entry: entryPx,
          exit: adjExit,
          qty,
          sl,
          tp,
          pnl,
          pnlPct,
          durationBars: i - position.entryIdx,
          reason,
        });
        if (pnl >= 0) {
          wins++;
          grossProfit += pnl;
        } else {
          grossLoss += -pnl;
        }
        position = null;
      }
    }

    equityCurve.push({ t: bar.t, equity });

    // New entries only when flat
    if (!position && evaluateEntry(def, candles, i)) {
      const rawEntry = bar.c;
      const entryPx =
        def.side === "long" ? rawEntry * (1 + slip) : rawEntry * (1 - slip);
      const riskCash = equity * riskPerTradePct;
      const qty = Math.max(riskCash / (entryPx * slPct), 0);
      if (qty <= 0) continue;

      let sl = def.side === "long" ? entryPx * (1 - slPct) : entryPx * (1 + slPct);
      let tp = def.side === "long" ? entryPx * (1 + tpPct) : entryPx * (1 - tpPct);
      let riskPerUnit = entryPx * slPct;

      if (def.engine === "module" && def.moduleId === "liq_grab_long_simple" && def.side === "long") {
        const rrMultiple = moduleParamNumber(def, "rrMultiple", def.risk.riskRewardMin ?? 3);
        sl = bar.l;
        riskPerUnit = Math.max(entryPx - sl, entryPx * 0.000001);
        tp = entryPx + riskPerUnit * rrMultiple;
      }

      const adjustedQty = Math.max(riskCash / riskPerUnit, 0);
      if (adjustedQty <= 0) continue;
      const cost = entryPx * adjustedQty * comm;
      equity -= cost;

      position = {
        side: def.side,
        entryIdx: i,
        entryPx,
        qty: adjustedQty,
        sl,
        tp,
      };
    }

    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, (peak - equity) / peak);
  }

  // Force close at last bar if still open
  if (position && candles.length > 0) {
    const last = candles[candles.length - 1];
    const bar = last;
    const { side, entryPx, qty, entryIdx } = position;
    const adjExit =
      side === "long" ? bar.c * (1 - slip) : bar.c * (1 + slip);
    const pnl =
      side === "long"
        ? (adjExit - entryPx) * qty - adjExit * qty * comm - entryPx * qty * comm
        : (entryPx - adjExit) * qty - adjExit * qty * comm - entryPx * qty * comm;
    const pnlPct = (pnl / (entryPx * qty)) * 100;
    equity += pnl;
    tradeLogs.push({
      entryIdx,
      exitIdx: candles.length - 1,
      entryTime: candles[entryIdx]?.t ?? bar.t,
      exitTime: bar.t,
      side,
      entry: entryPx,
      exit: adjExit,
      qty,
      sl: position.sl,
      tp: position.tp,
      pnl,
      pnlPct,
      durationBars: candles.length - 1 - entryIdx,
      reason: "eos",
    });
    if (pnl >= 0) {
      wins++;
      grossProfit += pnl;
    } else {
      grossLoss += -pnl;
    }
    equityCurve.push({ t: bar.t, equity });
  }

  const trades = tradeLogs.length;
  const winRate = trades ? wins / trades : 0;
  const profitFactor = grossLoss === 0 ? grossProfit : grossProfit / grossLoss;
  const totalReturnPct = ((equity - initialEquity) / initialEquity) * 100;

  return {
    winRate,
    profitFactor,
    maxDrawdownPct: maxDd * 100,
    totalReturnPct,
    trades,
    equityCurve,
    tradeLogs,
  };
}
