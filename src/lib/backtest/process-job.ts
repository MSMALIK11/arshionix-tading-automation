import { connectDB } from "@/lib/db/mongoose";
import { Backtest } from "@/models/Backtest";
import { Strategy } from "@/models/Strategy";
import { runBacktest } from "@/lib/backtest/engine";
import { logger } from "@/lib/logger";
import type { StrategyDefinition } from "@/lib/strategy/types";

/** Run backtest synchronously (API route); no external queue. */
export async function processBacktestJob(backtestId: string) {
  await connectDB();
  const bt = await Backtest.findById(backtestId);
  if (!bt) {
    logger.warn("backtest not found", { backtestId });
    return;
  }
  bt.status = "running";
  await bt.save();

  try {
    const strategy = await Strategy.findById(bt.strategyId);
    if (!strategy) throw new Error("Strategy not found");

    const params = bt.params as {
      candles: Parameters<typeof runBacktest>[0]["candles"];
      commissionPct: number;
      slippagePct: number;
      initialEquity: number;
      riskPerTradePct?: number;
    };

    const definition = strategy.definition as StrategyDefinition;
    const result = runBacktest({
      candles: params.candles,
      definition,
      commissionPct: params.commissionPct,
      slippagePct: params.slippagePct,
      initialEquity: params.initialEquity,
      riskPerTradePct: params.riskPerTradePct,
    });

    bt.status = "completed";
    bt.result = result as unknown as Record<string, unknown>;
    await bt.save();
  } catch (e) {
    bt.status = "failed";
    bt.error = e instanceof Error ? e.message : "unknown error";
    await bt.save();
    logger.error("backtest failed", { backtestId, err: e });
  }
}
