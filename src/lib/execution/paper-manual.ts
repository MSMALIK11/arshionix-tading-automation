import type { HydratedDocument } from "mongoose";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { Trade } from "@/models/Trade";
import { Order } from "@/models/Order";
import type { TradeDoc } from "@/models/Trade";
import { fetchBinanceSpotLastPrice } from "@/lib/market/binance-public";
import { closeTradeAtPrice } from "@/lib/execution/live-execution";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { writeAppLog } from "@/lib/logging/app-log";

const PAPER_EQUITY = Number(process.env.PAPER_EQUITY_USD ?? 10_000);

function normalizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** Open manual paper positions only (no linked strategy document). */
function manualOpenQuery(userId: string, symbol: string) {
  return {
    userId: new mongoose.Types.ObjectId(userId),
    symbol,
    status: "open" as const,
    strategyId: { $exists: false },
  };
}

export async function listOpenManualPaperTrades(userId: string) {
  await connectDB();
  const rows = await Trade.find({
    userId: new mongoose.Types.ObjectId(userId),
    status: "open",
    strategyId: { $exists: false },
    paper: true,
  })
    .sort({ openedAt: -1 })
    .lean();
  return rows.map((t) => ({
    id: t._id.toString(),
    symbol: t.symbol,
    side: t.side as string,
    qty: t.qty,
    entryPrice: t.entryPrice,
    openedAt: t.openedAt,
  }));
}

export async function executePaperManualOrder(opts: {
  userId: string;
  symbol: string;
  side: "buy" | "sell";
  /** Required for buy; ignored for sell (full close). */
  qty?: number;
}): Promise<{ tradeId: string; price: number; side: "buy" | "sell" }> {
  const symbol = normalizeSymbol(opts.symbol);
  if (symbol.length < 5) throw new AppError(400, "Invalid symbol", "BAD_SYMBOL");

  await connectDB();
  const user = await User.findById(opts.userId);
  if (!user) throw new AppError(404, "User not found", "NOT_FOUND");
  if (user.paperTrading === false) {
    throw new AppError(
      400,
      "Turn on paper trading in Settings to use manual paper orders.",
      "PAPER_REQUIRED"
    );
  }

  const price = await fetchBinanceSpotLastPrice(symbol);
  const commissionPct = Number(process.env.EXECUTION_COMMISSION_PCT ?? 0.0005) || 0;

  if (opts.side === "buy") {
    const qty = opts.qty;
    if (qty == null || !Number.isFinite(qty) || qty <= 0) throw new AppError(400, "Invalid qty", "BAD_QTY");
    const existing = await Trade.findOne(manualOpenQuery(opts.userId, symbol));
    if (existing) {
      throw new AppError(
        400,
        "You already have an open manual position for this symbol — sell it first.",
        "POSITION_EXISTS"
      );
    }

    const notional = qty * price * (1 + commissionPct);
    if (notional > PAPER_EQUITY * 1.001) {
      throw new AppError(
        400,
        `Order exceeds paper account notional (~$${PAPER_EQUITY.toLocaleString()}). Reduce quantity.`,
        "SIZE_LIMIT"
      );
    }

    const trade = await Trade.create({
      userId: user._id,
      symbol,
      side: "long",
      status: "open",
      paper: true,
      entryPrice: price,
      qty,
      meta: { source: "manual" },
    });

    await Order.create({
      userId: user._id,
      tradeId: trade._id,
      symbol,
      side: "buy",
      type: "market",
      qty,
      price,
      status: "filled",
      paper: true,
    });

    logger.info("Manual paper buy", { tradeId: trade._id.toString(), symbol, qty });
    await writeAppLog({
      userId: opts.userId,
      level: "info",
      source: "execution",
      message: "Manual paper buy",
      meta: { tradeId: trade._id.toString(), symbol, qty, price },
    }).catch(() => {});

    return { tradeId: trade._id.toString(), price, side: "buy" };
  }

  const row = await Trade.findOne(manualOpenQuery(opts.userId, symbol));
  if (!row || row.side !== "long") {
    throw new AppError(400, "No open long position for this symbol to sell.", "NO_POSITION");
  }

  const doc = row as HydratedDocument<TradeDoc>;
  const openQty = doc.qty;

  await closeTradeAtPrice(doc, price, "manual_sell");

  await Order.create({
    userId: user._id,
    tradeId: doc._id,
    symbol,
    side: "sell",
    type: "market",
    qty: openQty,
    price,
    status: "filled",
    paper: true,
  });

  logger.info("Manual paper sell", { tradeId: doc._id.toString(), symbol, qty: openQty });
  await writeAppLog({
    userId: opts.userId,
    level: "info",
    source: "execution",
    message: "Manual paper sell",
    meta: { tradeId: doc._id.toString(), symbol, qty: openQty, price },
  }).catch(() => {});

  return { tradeId: doc._id.toString(), price, side: "sell" };
}
