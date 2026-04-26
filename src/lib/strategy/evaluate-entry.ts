import "@/lib/strategy-runtime/register-modules";

import type { StrategyDefinition } from "@/lib/strategy/types";
import { rsi, sma, type Candle } from "@/lib/strategy/indicators";
import { getStrategyModule } from "@/lib/strategy-runtime/registry";

function passesVolumeFilter(def: StrategyDefinition, candles: Candle[], i: number): boolean {
  const mv = def.filters?.minVolume;
  if (mv == null || mv <= 0) return true;
  const v = candles[i]?.v;
  if (v == null || Number.isNaN(v)) return true;
  return v >= mv;
}

/** Returns true when entry rules fire on candle index `i`. */
export function evaluateEntry(def: StrategyDefinition, candles: Candle[], i: number): boolean {
  const engine = def.engine ?? "rules";
  let fire = false;

  if (engine === "module") {
    const id = def.moduleId;
    if (!id) return false;
    const fn = getStrategyModule(id);
    if (!fn) return false;
    fire = fn({ candles, i, side: def.side, params: def.moduleParams });
  } else {
    const closes = candles.map((c) => c.c);
    if (!def.entry) return false;
    if (def.entry.type === "rsi_cross") {
      const period = def.entry.rsiPeriod ?? 14;
      const thr = def.entry.rsiThreshold ?? 30;
      const r = rsi(closes, period);
      if (i < 2 || Number.isNaN(r[i]) || Number.isNaN(r[i - 1])) fire = false;
      else if (def.side === "long") {
        fire = r[i - 1] < thr && r[i] >= thr;
      } else {
        fire = r[i - 1] > thr && r[i] <= thr;
      }
    } else if (def.entry.type === "price_cross_ma") {
      const period = def.entry.maPeriod ?? 20;
      const ma = sma(closes, period);
      if (i < 1 || Number.isNaN(ma[i]) || Number.isNaN(ma[i - 1])) fire = false;
      else if (def.side === "long") {
        const prevBelow = candles[i - 1].c < ma[i - 1];
        const nowAbove = candles[i].c >= ma[i];
        fire = prevBelow && nowAbove;
      } else {
        const prevAbove = candles[i - 1].c > ma[i - 1];
        const nowBelow = candles[i].c <= ma[i];
        fire = prevAbove && nowBelow;
      }
    }
  }

  return fire && passesVolumeFilter(def, candles, i);
}
