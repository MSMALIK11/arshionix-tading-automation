import type { CandlestickData, LineData, UTCTimestamp } from "lightweight-charts";

/**
 * Exponential moving average over close prices (same convention as typical trading terminals).
 * First plotted point is SMA of the first `period` closes; subsequent points use EMA recurrence.
 */
export function candlesticksToEmaLine(
  candles: CandlestickData<UTCTimestamp>[],
  period: number
): LineData<UTCTimestamp>[] {
  if (period < 2 || candles.length < period) return [];
  const k = 2 / (period + 1);
  const out: LineData<UTCTimestamp>[] = [];
  let sum = 0;
  for (let j = 0; j < period; j++) sum += candles[j].close;
  let ema = sum / period;
  out.push({ time: candles[period - 1].time, value: ema });
  for (let i = period; i < candles.length; i++) {
    const close = candles[i].close;
    ema = close * k + ema * (1 - k);
    out.push({ time: candles[i].time, value: ema });
  }
  return out;
}
