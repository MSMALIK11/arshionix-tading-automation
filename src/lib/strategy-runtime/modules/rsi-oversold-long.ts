import { registerStrategyModule } from "@/lib/strategy-runtime/registry";
import * as ta from "@/lib/strategy-runtime/ta";

registerStrategyModule(
  {
    id: "rsi_oversold_long",
    label: "RSI cross up through threshold (long)",
    description: "RSI leaves oversold: prior bar below threshold, current at or above (Wilder RSI).",
  },
  (ctx) => {
    if (ctx.side !== "long") return false;
    const { candles, i } = ctx;
    const c = ta.closes(candles);
    const period = 14;
    const thr = 30;
    const r = ta.rsi(c, period);
    if (i < 2 || Number.isNaN(r[i]) || Number.isNaN(r[i - 1])) return false;
    return r[i - 1] < thr && r[i] >= thr;
  }
);
