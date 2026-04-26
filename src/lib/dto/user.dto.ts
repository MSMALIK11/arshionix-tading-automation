import { z } from "zod";

export const updateMeDto = z.object({
  paperTrading: z.boolean().optional(),
  riskProfile: z
    .object({
      maxRiskPerTradePct: z.number().positive().max(100).optional(),
      dailyLossLimitPct: z.number().positive().max(100).optional(),
    })
    .optional(),
});
