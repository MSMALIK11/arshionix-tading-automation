import { Trade } from "@/models/Trade";
import mongoose from "mongoose";

/** Block multiple open trades for same user/strategy/symbol (idempotency). */
export async function hasOpenDuplicate(
  userId: string,
  strategyId: string,
  symbol: string
): Promise<boolean> {
  const existing = await Trade.findOne({
    userId: new mongoose.Types.ObjectId(userId),
    strategyId: new mongoose.Types.ObjectId(strategyId),
    symbol,
    status: "open",
  }).lean();
  return !!existing;
}
