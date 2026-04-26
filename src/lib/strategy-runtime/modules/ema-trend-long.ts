import { registerStrategyModule } from "@/lib/strategy-runtime/registry";
import * as ta from "@/lib/strategy-runtime/ta";

registerStrategyModule(
  {
    id: "ema_trend_long",
    label: "EMA stack uptrend (long)",
    description: "Fast EMA above slow EMA and close above slow EMA (9 / 21).",
  },
  (ctx) => {
    if (ctx.side !== "long") return false;
    const { candles, i } = ctx;
    const c = ta.closes(candles);
    const fastP = 9;
    const slowP = 21;
    if (i < slowP) return false;
    const fast = ta.ema(c, fastP);
    const slow = ta.ema(c, slowP);
    return fast[i] > slow[i] && candles[i].c > slow[i];
  }
);
