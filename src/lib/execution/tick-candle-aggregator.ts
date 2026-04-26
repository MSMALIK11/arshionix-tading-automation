import type { Candle } from "@/lib/strategy/indicators";

/** Rolling 1m candles from ticks (close time = bucket start, `t` in unix seconds). */
export class TickCandleAggregator {
  private readonly intervalMs: number;
  private bucketStart: number | null = null;
  private o = 0;
  private h = 0;
  private l = 0;
  private c = 0;
  private readonly candles: Candle[] = [];
  private readonly maxCandles: number;

  constructor(options?: { intervalMs?: number; maxCandles?: number }) {
    this.intervalMs = options?.intervalMs ?? 60_000;
    this.maxCandles = options?.maxCandles ?? 400;
  }

  /** Returns the candle that just closed when the minute rolls over; otherwise null. */
  addTick(price: number, tsMs: number): Candle | null {
    const bucket = Math.floor(tsMs / this.intervalMs) * this.intervalMs;

    if (this.bucketStart === null) {
      this.bucketStart = bucket;
      this.o = this.h = this.l = this.c = price;
      return null;
    }

    if (bucket > this.bucketStart) {
      const closed: Candle = {
        t: Math.floor(this.bucketStart / 1000),
        o: this.o,
        h: this.h,
        l: this.l,
        c: this.c,
        v: 0,
      };
      this.candles.push(closed);
      while (this.candles.length > this.maxCandles) this.candles.shift();

      this.bucketStart = bucket;
      this.o = this.h = this.l = this.c = price;
      return closed;
    }

    this.h = Math.max(this.h, price);
    this.l = Math.min(this.l, price);
    this.c = price;
    return null;
  }

  get history(): Candle[] {
    return this.candles;
  }
}
