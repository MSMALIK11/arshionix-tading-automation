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
  excludeRedInsideBar: boolean;
  requireSweepReclaim: boolean;
  minClosePctInBar: number;
  minRiskAtrMult: number;
  useAdxCap: boolean;
  adxLen: number;
  adxMax: number;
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
    excludeRedInsideBar: bool(p.excludeRedInsideBar, true),
    requireSweepReclaim: bool(p.requireSweepReclaim, true),
    minClosePctInBar: num(p.minClosePctInBar, 0),
    minRiskAtrMult: num(p.minRiskAtrMult, 0),
    useAdxCap: bool(p.useAdxCap, false),
    adxLen: Math.max(5, Math.floor(num(p.adxLen, 14))),
    adxMax: num(p.adxMax, 40),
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
  const prior = candles[i - 2];
  const redRange = prev.h - prev.l;
  const redBody = prev.o - prev.c;
  const redBodyPct = bodyPct(redBody, redRange);
  const greenRange = bar.h - bar.l;
  const greenBody = bar.c - bar.o;
  const greenBodyPct = bodyPct(greenBody, greenRange);
  const closePctFromLow = greenRange > TICK_SIZE ? ((bar.c - bar.l) / greenRange) * 100 : 0;
  const prevRed = prev.c < prev.o && redBodyPct >= p.minRedBodyPct;
  const currGreen = bar.c > bar.o && greenBodyPct >= p.minGreenBodyPct;
  const sweepDepth = prev.l - bar.l;
  const grab = bar.l < prev.l && (p.minSweepTicks === 0 || sweepDepth >= p.minSweepTicks * TICK_SIZE);
  const reclaimOk = !p.requireSweepReclaim || bar.c > prev.l;
  const closePctOk = p.minClosePctInBar <= 0 || closePctFromLow >= p.minClosePctInBar;
  const redInsidePrior = prior ? prev.h <= prior.h && prev.l >= prior.l : false;
  const liquidityRedOk = !p.excludeRedInsideBar || !redInsidePrior;
  return prevRed && currGreen && grab && reclaimOk && closePctOk && liquidityRedOk;
}

registerStrategyModule(
  {
    id: "liq_grab_long_simple",
    label: "Liquidity grab long (simple)",
    description:
      "Previous candle red, current candle green, current low sweeps prior low. Pine reference: Liq grab long simple.",
    inputs: [
      {
        key: "minRedBodyPct",
        label: "Min red candle body (% of range)",
        type: "number",
        defaultValue: 0,
        min: 0,
        max: 100,
        step: 1,
        group: "Candle bodies",
      },
      {
        key: "minGreenBodyPct",
        label: "Min green candle body (% of range)",
        type: "number",
        defaultValue: 0,
        min: 0,
        max: 100,
        step: 1,
        group: "Candle bodies",
      },
      {
        key: "rrMultiple",
        label: "Take profit (R multiple)",
        type: "number",
        defaultValue: 3,
        min: 0.1,
        step: 0.1,
        group: "Risk / reward",
      },
      {
        key: "useEmaTrend",
        label: "Long only when close > EMA",
        type: "boolean",
        defaultValue: false,
        group: "Filters",
      },
      {
        key: "trendEmaLen",
        label: "Trend EMA length",
        type: "number",
        defaultValue: 200,
        min: 1,
        step: 1,
        group: "Filters",
      },
      {
        key: "minSweepTicks",
        label: "Min sweep depth (ticks past prior low)",
        type: "number",
        defaultValue: 0,
        min: 0,
        step: 1,
        group: "Filters",
      },
      {
        key: "cooldownBars",
        label: "Min bars between entries",
        type: "number",
        defaultValue: 0,
        min: 0,
        step: 1,
        group: "Filters",
      },
      {
        key: "excludeRedInsideBar",
        label: "Red liquidity bar is not inside prior bar",
        type: "boolean",
        defaultValue: true,
        group: "Filters",
      },
      {
        key: "requireSweepReclaim",
        label: "Require close above prior low",
        type: "boolean",
        defaultValue: true,
        group: "Quality",
      },
      {
        key: "minClosePctInBar",
        label: "Min close % in signal bar range",
        type: "number",
        defaultValue: 0,
        min: 0,
        max: 100,
        step: 1,
        group: "Quality",
      },
      {
        key: "minRiskAtrMult",
        label: "Min risk vs ATR(14)",
        type: "number",
        defaultValue: 0,
        min: 0,
        step: 0.01,
        group: "Quality",
      },
      {
        key: "useAdxCap",
        label: "Skip very strong trends (ADX cap)",
        type: "boolean",
        defaultValue: false,
        group: "Quality",
      },
      {
        key: "adxLen",
        label: "ADX length",
        type: "number",
        defaultValue: 14,
        min: 5,
        step: 1,
        group: "Quality",
      },
      {
        key: "adxMax",
        label: "Max ADX",
        type: "number",
        defaultValue: 40,
        min: 10,
        step: 1,
        group: "Quality",
      },
    ],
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
    const atrValues = ta.atr(candles, 14);
    const riskAtrOk = p.minRiskAtrMult <= 0 || (Number.isFinite(atrValues[i]) && risk >= atrValues[i] * p.minRiskAtrMult);
    const adxValues = p.useAdxCap ? ta.adx(candles, p.adxLen) : [];
    const adxOk = !p.useAdxCap || (Number.isFinite(adxValues[i]) && adxValues[i] <= p.adxMax);
    return grab && trendOk && cooldownOk && obOk && risk > TICK_SIZE && riskAtrOk && adxOk && p.rrMultiple > 0;
  }
);
