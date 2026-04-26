/**
 * Pine-flavored helpers for strategy modules (all pure math on series + bar index).
 */
import { ema, rsi, sma, type Candle } from "@/lib/strategy/indicators";

export function closes(candles: Candle[]): number[] {
  return candles.map((c) => c.c);
}

export function crossover(a: number[], b: number[], i: number): boolean {
  if (i < 1) return false;
  const ai = a[i];
  const aim = a[i - 1];
  const bi = b[i];
  const bim = b[i - 1];
  if ([ai, aim, bi, bim].some((x) => Number.isNaN(x))) return false;
  return aim <= bim && ai > bi;
}

export function crossunder(a: number[], b: number[], i: number): boolean {
  if (i < 1) return false;
  const ai = a[i];
  const aim = a[i - 1];
  const bi = b[i];
  const bim = b[i - 1];
  if ([ai, aim, bi, bim].some((x) => Number.isNaN(x))) return false;
  return aim >= bim && ai < bi;
}

export { rsi, sma, ema };
