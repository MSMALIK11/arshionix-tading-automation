/**
 * Pine-flavored helpers for strategy modules (all pure math on series + bar index).
 */
import { ema, rsi, sma, type Candle } from "@/lib/strategy/indicators";

export function closes(candles: Candle[]): number[] {
  return candles.map((c) => c.c);
}

export function trueRange(candles: Candle[]): number[] {
  return candles.map((bar, i) => {
    if (i === 0) return bar.h - bar.l;
    const prevClose = candles[i - 1].c;
    return Math.max(bar.h - bar.l, Math.abs(bar.h - prevClose), Math.abs(bar.l - prevClose));
  });
}

export function rma(values: number[], period: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = (prev * (period - 1) + values[i]) / period;
    out[i] = prev;
  }
  return out;
}

export function atr(candles: Candle[], period = 14): number[] {
  return rma(trueRange(candles), period);
}

export function adx(candles: Candle[], period = 14): number[] {
  const plusDm: number[] = new Array(candles.length).fill(0);
  const minusDm: number[] = new Array(candles.length).fill(0);
  const tr = trueRange(candles);

  for (let i = 1; i < candles.length; i++) {
    const upMove = candles[i].h - candles[i - 1].h;
    const downMove = candles[i - 1].l - candles[i].l;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }

  const atrValues = rma(tr, period);
  const plusSmoothed = rma(plusDm, period);
  const minusSmoothed = rma(minusDm, period);
  const dx = candles.map((_, i) => {
    const atrValue = atrValues[i];
    if (!Number.isFinite(atrValue) || atrValue === 0) return NaN;
    const plusDi = (plusSmoothed[i] / atrValue) * 100;
    const minusDi = (minusSmoothed[i] / atrValue) * 100;
    const sum = plusDi + minusDi;
    return sum === 0 ? 0 : (Math.abs(plusDi - minusDi) / sum) * 100;
  });

  return rma(dx.map((value) => (Number.isFinite(value) ? value : 0)), period);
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
