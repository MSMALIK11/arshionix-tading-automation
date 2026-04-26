import type { UserDoc } from "@/models/User";
import { logger } from "@/lib/logger";

/** Reset daily loss bucket if UTC day changed (simple yyyy-mm-dd key). */
export function rolloverDailyLossIfNeeded(user: UserDoc): UserDoc {
  const day = new Date().toISOString().slice(0, 10);
  const rp = user.riskProfile ?? {
    maxRiskPerTradePct: 1,
    dailyLossLimitPct: 5,
    dailyLossUsedPct: 0,
    lastResetDay: "",
  };
  if (rp.lastResetDay !== day) {
    rp.dailyLossUsedPct = 0;
    rp.lastResetDay = day;
  }
  return user;
}

export function canOpenTrade(
  user: UserDoc,
  estimatedLossPctOfEquity: number
): { ok: boolean; reason?: string } {
  rolloverDailyLossIfNeeded(user);
  const rp = user.riskProfile!;
  if (estimatedLossPctOfEquity > rp.maxRiskPerTradePct) {
    return { ok: false, reason: "MAX_RISK_PER_TRADE" };
  }
  if (rp.dailyLossUsedPct + estimatedLossPctOfEquity > rp.dailyLossLimitPct) {
    logger.warn("daily loss gate", { userId: user._id });
    return { ok: false, reason: "DAILY_LOSS_LIMIT" };
  }
  return { ok: true };
}

export function recordPaperLoss(user: UserDoc, lossPct: number): void {
  rolloverDailyLossIfNeeded(user);
  user.riskProfile!.dailyLossUsedPct += Math.max(0, lossPct);
}

/** Position size from equity and SL distance — returns qty (units). */
export function positionQtyFromRisk(
  equity: number,
  riskPct: number,
  entryPx: number,
  stopPx: number
): number {
  const riskUsd = equity * (riskPct / 100);
  const perUnitRisk = Math.abs(entryPx - stopPx);
  if (perUnitRisk <= 0) return 0;
  return riskUsd / perUnitRisk;
}
