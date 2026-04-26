import { registerStrategyModule } from "@/lib/strategy-runtime/registry";
import * as ta from "@/lib/strategy-runtime/ta";

const TICK_SIZE = 1e-8;

type LiqGrabParams = {
  minRedBodyPct: number;
  minGreenBodyPct: number;
  rrMultiple: number;
  useEmaTrend: boolean;
  trendEmaLen: number;
  minSweepTicks: number;
  cooldownBars: number;
  useObFilter: boolean;
  swingLenOb: number;
  obTfInput: string;
  invalidateBelowOb: boolean;
  showObZone: boolean;
};

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function params(raw: unknown): LiqGrabParams {
  const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    minRedBodyPct: num(p.minRedBodyPct, 0),
    minGreenBodyPct: num(p.minGreenBodyPct, 0),
    rrMultiple: num(p.rrMultiple, 3),
    useEmaTrend: bool(p.useEmaTrend, false),
    trendEmaLen: Math.max(1, Math.floor(num(p.trendEmaLen, 200))),
    minSweepTicks: Math.max(0, Math.floor(num(p.minSweepTicks, 0))),
    cooldownBars: Math.max(0, Math.floor(num(p.cooldownBars, 0))),
    useObFilter: bool(p.useObFilter, false),
    swingLenOb: Math.max(2, Math.floor(num(p.swingLenOb, 10))),
    obTfInput: typeof p.obTfInput === "string" ? p.obTfInput : "60",
    invalidateBelowOb: bool(p.invalidateBelowOb, true),
    showObZone: bool(p.showObZone, true),
  };
}

function bodyPct(body: number, range: number): number {
  return range > TICK_SIZE ? (body / range) * 100 : 0;
}

function baseSetup(ctx: { candles: { o: number; h: number; l: number; c: number }[]; i: number }, p: LiqGrabParams) {
  const { candles, i } = ctx;
  if (i < 1) return false;
  const prev = candles[i - 1];
  const bar = candles[i];
  const redRange = prev.h - prev.l;
  const redBody = prev.o - prev.c;
  const redBodyPct = bodyPct(redBody, redRange);
  const greenRange = bar.h - bar.l;
  const greenBody = bar.c - bar.o;
  const greenBodyPct = bodyPct(greenBody, greenRange);
  const prevRed = prev.c < prev.o && redBodyPct >= p.minRedBodyPct;
  const currGreen = bar.c > bar.o && greenBodyPct >= p.minGreenBodyPct;
  const sweepDepth = prev.l - bar.l;
  return bar.l < prev.l && prevRed && currGreen && (p.minSweepTicks === 0 || sweepDepth >= p.minSweepTicks * TICK_SIZE);
}

registerStrategyModule(
  {
    id: "liq_grab_long_simple",
    label: "Liquidity grab long (simple)",
    description:
      "Previous candle red, current candle green, current low sweeps prior low. Pine reference: Liq grab long simple.",
  },
  (ctx) => {
    if (ctx.side !== "long") return false;
    const p = params(ctx.params);
    const { candles, i } = ctx;
    if (i < 1) return false;

    const bar = candles[i];
    const grab = baseSetup(ctx, p);

    let trendOk = true;
    if (p.useEmaTrend) {
      const ema = ta.ema(ta.closes(candles), p.trendEmaLen);
      trendOk = !Number.isNaN(ema[i]) && bar.c > ema[i];
    }

    let cooldownOk = true;
    if (p.cooldownBars > 0) {
      for (let j = Math.max(1, i - p.cooldownBars); j < i; j++) {
        if (baseSetup({ candles, i: j }, p)) {
          cooldownOk = false;
          break;
        }
      }
    }

    // OB settings are stored/configurable now; HTF request.security-style OB execution will be added as a dedicated module pass.
    const obOk = !p.useObFilter;
    const risk = bar.c - bar.l;
    return grab && trendOk && cooldownOk && obOk && risk > TICK_SIZE && p.rrMultiple > 0;
  }
);
