import type { HydratedDocument } from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { Strategy } from "@/models/Strategy";
import { Trade } from "@/models/Trade";
import { Order } from "@/models/Order";
import type { TradeDoc } from "@/models/Trade";
import type { StrategyDefinition } from "@/lib/strategy/types";
import type { Candle } from "@/lib/strategy/indicators";
import { evaluateEntry } from "@/lib/strategy/evaluate-entry";
import { hasOpenDuplicate } from "@/lib/execution/duplicate-guard";
import { canOpenTrade, positionQtyFromRisk, recordPaperLoss } from "@/lib/risk/manager";
import { placeDeltaMarketOrderForUser } from "@/lib/broker/delta-orders";
import { sendTradeAlert } from "@/lib/alerts/trade-alerts";
import { logger } from "@/lib/logger";
import { writeAppLog } from "@/lib/logging/app-log";

const PAPER_EQUITY = Number(process.env.PAPER_EQUITY_USD ?? 10_000);

function orderSideFromTrade(side: "long" | "short"): "buy" | "sell" {
  return side === "long" ? "buy" : "sell";
}

function moduleParamNumber(def: StrategyDefinition, key: string, fallback: number): number {
  const raw = def.moduleParams?.[key];
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Settle an open trade at exit (fees, PnL, daily loss bucket). Used by SL/TP ticks and manual paper sells. */
export async function closeTradeAtPrice(trade: HydratedDocument<TradeDoc>, exitPrice: number, reason: string) {
  const side = trade.side as "long" | "short";
  const gross =
    side === "long"
      ? (exitPrice - trade.entryPrice) * trade.qty
      : (trade.entryPrice - exitPrice) * trade.qty;
  const feeEstimate = exitPrice * trade.qty * (Number(process.env.EXECUTION_COMMISSION_PCT ?? 0.0005) || 0);
  const pnl = gross - feeEstimate;

  trade.exitPrice = exitPrice;
  trade.status = "closed";
  trade.closedAt = new Date();
  trade.pnl = pnl;
  trade.pnlPct = trade.entryPrice * trade.qty !== 0 ? (pnl / (trade.entryPrice * trade.qty)) * 100 : 0;
  trade.commission = (trade.commission ?? 0) + feeEstimate;
  trade.meta = { ...(trade.meta ?? {}), exitReason: reason };
  await trade.save();

  const user = await User.findById(trade.userId);
  if (user && pnl < 0) {
    recordPaperLoss(user, Math.min(5, Math.abs(trade.pnlPct ?? 0)));
    await user.save();
  }

  await writeAppLog({
    userId: trade.userId.toString(),
    level: "info",
    source: "execution",
    message: `Trade closed ${reason}`,
    meta: { tradeId: trade._id.toString(), pnl, symbol: trade.symbol },
  }).catch(() => {});
  await sendTradeAlert("close", trade);
}

/** Check open trades for symbol — exit on SL/TP vs last price (tick granularity). */
export async function checkOpenTradeExits(symbol: string, lastPrice: number): Promise<void> {
  await connectDB();
  const open = await Trade.find({ symbol, status: "open" }).lean();
  for (const t of open) {
    const trade = await Trade.findById(t._id);
    if (!trade) continue;
    const side = trade.side as "long" | "short";
    const sl = trade.stopLoss;
    const tp = trade.takeProfit;
    if (sl == null || tp == null) continue;

    let hit: string | null = null;
    if (side === "long") {
      if (lastPrice <= sl) hit = "sl";
      else if (lastPrice >= tp) hit = "tp";
    } else {
      if (lastPrice >= sl) hit = "sl";
      else if (lastPrice <= tp) hit = "tp";
    }
    if (hit) await closeTradeAtPrice(trade, lastPrice, hit);
  }
}

export type LiveSessionRow = {
  userId: import("mongoose").Types.ObjectId;
  strategyId: import("mongoose").Types.ObjectId;
  symbol: string;
  paper?: boolean;
};

/** After a 1m candle closes, evaluate sessions that match symbol. */
export async function processClosedCandle(
  symbol: string,
  candles: Candle[],
  sessions: LiveSessionRow[]
): Promise<void> {
  if (candles.length < 5) return;
  const i = candles.length - 1;

  await connectDB();

  for (const sess of sessions) {
    if (sess.symbol !== symbol) continue;

    const strategy = await Strategy.findById(sess.strategyId);
    if (!strategy) continue;
    const def = strategy.definition as StrategyDefinition;
    if (def.symbol && def.symbol !== symbol) continue;

    if (!(await evaluateEntry(def, candles, i))) continue;

    const user = await User.findById(sess.userId);
    if (!user) continue;

    if (await hasOpenDuplicate(sess.userId.toString(), sess.strategyId.toString(), symbol)) continue;

    const lastClose = candles[i].c;
    const entryPx = lastClose;
    let sl =
      def.side === "long" ? entryPx * (1 - def.risk.stopLossPct) : entryPx * (1 + def.risk.stopLossPct);
    let tp =
      def.side === "long" ? entryPx * (1 + def.risk.takeProfitPct) : entryPx * (1 - def.risk.takeProfitPct);

    if (def.engine === "module" && def.moduleId === "liq_grab_long_simple" && def.side === "long") {
      const rrMultiple = moduleParamNumber(def, "rrMultiple", def.risk.riskRewardMin ?? 3);
      sl = candles[i].l;
      tp = entryPx + Math.max(entryPx - sl, entryPx * 0.000001) * rrMultiple;
    }

    const riskPct = user.riskProfile?.maxRiskPerTradePct ?? 1;
    const gate = canOpenTrade(user, riskPct);
    if (!gate.ok) continue;

    const equity = user.paperTrading ? PAPER_EQUITY : PAPER_EQUITY;
    const qty = positionQtyFromRisk(equity, riskPct, entryPx, sl);
    if (qty <= 0) continue;

    const sessionPaper = sess.paper !== false;
    const useLiveBroker = user.paperTrading === false && !sessionPaper;
    const paper = !useLiveBroker;

    const trade = await Trade.create({
      userId: sess.userId,
      strategyId: sess.strategyId,
      symbol,
      side: def.side,
      status: "open",
      paper,
      entryPrice: entryPx,
      qty,
      stopLoss: sl,
      takeProfit: tp,
      meta: { source: "live", candleT: candles[i].t },
    });

    if (paper) {
      await Order.create({
        userId: sess.userId,
        tradeId: trade._id,
        symbol,
        side: orderSideFromTrade(def.side),
        type: "market",
        qty,
        price: entryPx,
        status: "filled",
        paper: true,
      });
      logger.info("Paper trade opened", {
        tradeId: trade._id.toString(),
        symbol,
        side: def.side,
      });
      await writeAppLog({
        userId: sess.userId.toString(),
        level: "info",
        source: "execution",
        message: "Paper trade opened",
        meta: { tradeId: trade._id.toString(), symbol },
      }).catch(() => {});
      await sendTradeAlert("open", trade);
      continue;
    }

    try {
      const placed = await placeDeltaMarketOrderForUser({
        userId: sess.userId,
        tradeId: trade._id,
        symbol,
        side: orderSideFromTrade(def.side),
        qty,
        price: entryPx,
      });
      if (!placed.ok) {
        logger.warn("Live trade skipped — missing Delta credentials or product id", {
          userId: sess.userId.toString(),
          symbol,
        });
        await Trade.deleteOne({ _id: trade._id });
        continue;
      }

      logger.info("Live order placed", { tradeId: trade._id.toString(), brokerId: placed.brokerId });
      await writeAppLog({
        userId: sess.userId.toString(),
        level: "info",
        source: "execution",
        message: "Live order placed",
        meta: { tradeId: trade._id.toString(), brokerId: placed.brokerId },
      }).catch(() => {});
      await sendTradeAlert("open", trade);
    } catch (e) {
      logger.error("Live order failed", { err: e, tradeId: trade._id.toString() });
      await Trade.deleteOne({ _id: trade._id });
      await writeAppLog({
        userId: sess.userId.toString(),
        level: "error",
        source: "execution",
        message: "Live order failed",
        meta: { error: String(e) },
      }).catch(() => {});
    }
  }
}
