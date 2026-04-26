import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { ExecutionSession } from "@/models/ExecutionSession";
import { TickCandleAggregator } from "@/lib/execution/tick-candle-aggregator";
import { checkOpenTradeExits, processClosedCandle } from "@/lib/execution/live-execution";
import { logger } from "@/lib/logger";

const aggregators = new Map<string, TickCandleAggregator>();

function getAgg(symbol: string): TickCandleAggregator {
  let a = aggregators.get(symbol);
  if (!a) {
    a = new TickCandleAggregator();
    aggregators.set(symbol, a);
  }
  return a;
}

/**
 * Called from custom server on each price tick (no Redis).
 * SL/TP on every tick; strategy entry evaluation on 1m candle close.
 */
export async function processPriceTick(symbol: string, price: number, tsMs: number): Promise<void> {
  try {
    await connectDB();
    await checkOpenTradeExits(symbol, price);

    const agg = getAgg(symbol);
    const closed = agg.addTick(price, tsMs);
    const history = agg.history;
    if (!closed) return;

    const sessions = await ExecutionSession.find({
      status: "running",
      symbol,
    })
      .select("userId strategyId symbol paper")
      .lean();

    if (sessions.length === 0) return;

    await processClosedCandle(
      symbol,
      history,
      sessions.map((s) => ({
        userId: s.userId as mongoose.Types.ObjectId,
        strategyId: s.strategyId as mongoose.Types.ObjectId,
        symbol: s.symbol,
        paper: s.paper,
      }))
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes("MONGODB_URI")) {
      logger.warn("processPriceTick error", { err: e });
    }
  }
}
