import type { Candle } from "@/lib/strategy/indicators";

/** Per-bar context passed to registered TS strategy modules (Pine-like bar index). */
export type BarContext = {
  candles: Candle[];
  /** Current bar index (0-based). */
  i: number;
  side: "long" | "short";
  params?: Record<string, unknown>;
};

export type StrategyModuleFn = (ctx: BarContext) => boolean;
