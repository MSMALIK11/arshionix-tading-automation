import { z } from "zod";

export const runBacktestDto = z.object({
  strategyId: z.string().min(1),
  candles: z
    .array(
      z.object({
        t: z.number(),
        o: z.number(),
        h: z.number(),
        l: z.number(),
        c: z.number(),
        v: z.number().optional(),
      })
    )
    .min(10),
  commissionPct: z.number().min(0).max(1).default(0.0005),
  slippagePct: z.number().min(0).max(1).default(0.0002),
  initialEquity: z.number().positive().default(10000),
  /** Fraction of equity at risk per trade (e.g. 0.01 = 1%). */
  riskPerTradePct: z.number().positive().max(1).optional(),
});
