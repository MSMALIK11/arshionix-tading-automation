import { z } from "zod";

const entrySchema = z.object({
  type: z.enum(["rsi_cross", "price_cross_ma"]),
  rsiPeriod: z.number().optional(),
  rsiThreshold: z.number().optional(),
  maPeriod: z.number().optional(),
});

export const strategySourceDto = z.object({
  kind: z.enum(["json", "pine", "typescript"]).default("json"),
  code: z.string().max(100000),
  status: z.enum(["executable", "draft", "needs_review"]).default("draft"),
  version: z.number().int().positive().default(1),
  validationErrors: z.array(z.string()).default([]),
});

/**
 * Strategy definition:
 * - `rules` — JSON entry conditions evaluated by `evaluate-entry` (legacy DSL).
 * - `module` — registered TypeScript strategy in `strategy-runtime/modules` (`moduleId`).
 *
 * Pine Script is stored via `pineScript` on create only; execution is rules or module engines.
 */
export const strategyDefinitionDto = z
  .object({
    symbol: z.string().min(1),
    timeframe: z.string().default("1h"),
    side: z.enum(["long", "short"]).default("long"),
    engine: z.enum(["rules", "module"]).default("rules"),
    entry: entrySchema.optional(),
    moduleId: z.string().min(1).optional(),
    moduleParams: z.record(z.string(), z.unknown()).optional(),
    risk: z.object({
      stopLossPct: z.number().positive(),
      takeProfitPct: z.number().positive(),
      riskRewardMin: z.number().positive().optional(),
    }),
    filters: z
      .object({
        minVolume: z.number().optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    const engine = data.engine ?? "rules";
    if (engine === "rules" && !data.entry) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "entry is required when engine is rules",
        path: ["entry"],
      });
    }
    if (engine === "module" && !(data.moduleId && data.moduleId.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "moduleId is required when engine is module",
        path: ["moduleId"],
      });
    }
  });

export const createStrategyDto = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  definition: strategyDefinitionDto,
  source: strategySourceDto.optional(),
  pineScript: z.string().max(50000).optional(),
  isActive: z.boolean().optional(),
});

export const updateStrategyDto = createStrategyDto.partial();
