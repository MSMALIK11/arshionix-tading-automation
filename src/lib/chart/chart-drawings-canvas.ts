import type { IChartApi, ISeriesApi, UTCTimestamp } from "lightweight-charts";

export type DrawingToolMode = "pan" | "trendline" | "fibonacci" | "support-resistance" | "rectangle";

export type ChartDrawingSettings = {
  color?: string;
  fillColor?: string;
  lineWidth?: number;
  label?: string;
};

export type ChartDrawing =
  | {
      id: string;
      kind: "trendline";
      t1: UTCTimestamp;
      p1: number;
      t2: UTCTimestamp;
      p2: number;
      settings?: ChartDrawingSettings;
    }
  | {
      id: string;
      kind: "fibonacci";
      t1: UTCTimestamp;
      p1: number;
      t2: UTCTimestamp;
      p2: number;
      settings?: ChartDrawingSettings;
    }
  | {
      id: string;
      kind: "support-resistance";
      t1: UTCTimestamp;
      p1: number;
      t2: UTCTimestamp;
      p2: number;
      settings?: ChartDrawingSettings;
    }
  | {
      id: string;
      kind: "rectangle";
      t1: UTCTimestamp;
      p1: number;
      t2: UTCTimestamp;
      p2: number;
      settings?: ChartDrawingSettings;
    };

export type ChartDrawingDraft =
  | { kind: "trendline"; t1: UTCTimestamp; p1: number; t2: UTCTimestamp; p2: number }
  | { kind: "fibonacci"; t1: UTCTimestamp; p1: number; t2: UTCTimestamp; p2: number }
  | { kind: "support-resistance"; t1: UTCTimestamp; p1: number; t2: UTCTimestamp; p2: number }
  | { kind: "rectangle"; t1: UTCTimestamp; p1: number; t2: UTCTimestamp; p2: number };

function drawingLineWidth(settings?: ChartDrawingSettings): number {
  const raw = Number(settings?.lineWidth ?? 2);
  return Number.isFinite(raw) ? Math.max(1, Math.min(10, raw)) : 2;
}

function timeToUnixSeconds(t: unknown): UTCTimestamp | null {
  if (typeof t === "number" && Number.isFinite(t)) return t as UTCTimestamp;
  return null;
}

/** Map pointer position on the chart container to time + price (candlestick series). */
export function chartPointFromClient(
  chartContainer: HTMLElement,
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  clientX: number,
  clientY: number
): { time: UTCTimestamp; price: number } | null {
  const r = chartContainer.getBoundingClientRect();
  const x = clientX - r.left;
  const y = clientY - r.top;
  const rawT = chart.timeScale().coordinateToTime(x);
  const rawP = series.coordinateToPrice(y);
  if (rawT === null || rawP === null) return null;
  const time = timeToUnixSeconds(rawT);
  if (time === null) return null;
  const price = typeof rawP === "number" ? rawP : Number(rawP);
  if (!Number.isFinite(price)) return null;
  return { time, price };
}

export function paintChartDrawings(
  canvas: HTMLCanvasElement,
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  drawings: ChartDrawing[],
  draft: ChartDrawingDraft | null,
  selectedDrawingId?: string | null
): void {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const rect = canvas.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  if (w < 1 || h < 1) return;

  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const strokeCommitted = (settings?: ChartDrawingSettings) => {
    ctx.strokeStyle = settings?.color ?? "#2962ff";
    ctx.globalAlpha = 1;
    ctx.lineWidth = drawingLineWidth(settings);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
  };

  const strokeDraft = () => {
    ctx.strokeStyle = "#2962ff";
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([6, 4]);
  };

  const paintTrend = (
    t1: UTCTimestamp,
    p1: number,
    t2: UTCTimestamp,
    p2: number,
    draft: boolean,
    settings?: ChartDrawingSettings
  ) => {
    const x1 = chart.timeScale().timeToCoordinate(t1);
    const y1 = series.priceToCoordinate(p1);
    const x2 = chart.timeScale().timeToCoordinate(t2);
    const y2 = series.priceToCoordinate(p2);
    if (x1 == null || y1 == null || x2 == null || y2 == null) return;
    if (draft) strokeDraft();
    else strokeCommitted(settings);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (!draft && settings?.label) {
      ctx.fillStyle = settings.color ?? "#2962ff";
      ctx.font = "600 11px ui-sans-serif, system-ui";
      ctx.fillText(settings.label, x2 + 6, y2 - 6);
    }
  };

  const paintHandle = (x: number, y: number) => {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#2962ff";
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const paintSelectedHandles = (drawing: ChartDrawing) => {
    const x1 = chart.timeScale().timeToCoordinate(drawing.t1);
    const y1 = series.priceToCoordinate(drawing.p1);
    const x2 = chart.timeScale().timeToCoordinate(drawing.t2);
    const y2 = series.priceToCoordinate(drawing.p2);
    if (x1 == null || y1 == null || x2 == null || y2 == null) return;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#2962ff";
    ctx.lineWidth = Math.max(1, drawingLineWidth(drawing.settings));
    ctx.setLineDash([4, 4]);

    if (drawing.kind === "rectangle") {
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const width = Math.abs(x2 - x1);
      const height = Math.abs(y2 - y1);
      ctx.strokeRect(left, top, width, height);
      paintHandle(x1, y1);
      paintHandle(x2, y2);
      paintHandle(x1, y2);
      paintHandle(x2, y1);
    } else if (drawing.kind === "support-resistance") {
      ctx.beginPath();
      ctx.moveTo(0, y1);
      ctx.lineTo(w, y1);
      ctx.stroke();
      paintHandle(18, y1);
      paintHandle(w - 18, y1);
    } else {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      paintHandle(x1, y1);
      paintHandle(x2, y2);
    }

    ctx.restore();
  };

  const paintRect = (
    t1: UTCTimestamp,
    p1: number,
    t2: UTCTimestamp,
    p2: number,
    draft: boolean,
    settings?: ChartDrawingSettings
  ) => {
    const x1 = chart.timeScale().timeToCoordinate(t1);
    const y1 = series.priceToCoordinate(p1);
    const x2 = chart.timeScale().timeToCoordinate(t2);
    const y2 = series.priceToCoordinate(p2);
    if (x1 == null || y1 == null || x2 == null || y2 == null) return;
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    if (draft) strokeDraft();
    else strokeCommitted(settings);
    if (!draft) {
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = settings?.fillColor ?? settings?.color ?? "#2962ff";
      ctx.fillRect(left, top, rw, rh);
      ctx.globalAlpha = 1;
      strokeCommitted(settings);
    }
    ctx.strokeRect(left, top, rw, rh);
    if (!draft && settings?.label) {
      ctx.fillStyle = settings?.color ?? "#2962ff";
      ctx.font = "600 11px ui-sans-serif, system-ui";
      ctx.fillText(settings.label, left + 6, top + 14);
    }
  };

  const paintSupportResistance = (
    p1: number,
    draft: boolean,
    settings?: ChartDrawingSettings
  ) => {
    const y = series.priceToCoordinate(p1);
    if (y == null) return;
    if (draft) strokeDraft();
    else strokeCommitted(settings);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    if (!draft && settings?.label) {
      ctx.fillStyle = settings?.color ?? "#2962ff";
      ctx.font = "600 11px ui-sans-serif, system-ui";
      ctx.fillText(settings.label, 10, y - 6);
    }
  };

  const paintFibonacci = (
    t1: UTCTimestamp,
    p1: number,
    t2: UTCTimestamp,
    p2: number,
    draft: boolean,
    settings?: ChartDrawingSettings
  ) => {
    const x1 = chart.timeScale().timeToCoordinate(t1);
    const x2 = chart.timeScale().timeToCoordinate(t2);
    if (x1 == null || x2 == null) return;
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const color = settings?.color ?? "#2962ff";
    const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
    if (draft) strokeDraft();
    else strokeCommitted(settings);
    for (const level of levels) {
      const price = p1 + (p2 - p1) * level;
      const y = series.priceToCoordinate(price);
      if (y == null) continue;
      ctx.globalAlpha = draft ? 0.55 : level === 0 || level === 1 ? 0.9 : 0.55;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      if (!draft) {
        ctx.fillStyle = color;
        ctx.font = "600 10px ui-sans-serif, system-ui";
        ctx.fillText(`${Math.round(level * 1000) / 10}%`, right + 6, y + 3);
      }
    }
    ctx.globalAlpha = 1;
  };

  strokeCommitted();
  for (const d of drawings) {
    if (d.kind === "trendline") {
      paintTrend(d.t1, d.p1, d.t2, d.p2, false, d.settings);
    } else if (d.kind === "fibonacci") {
      paintFibonacci(d.t1, d.p1, d.t2, d.p2, false, d.settings);
    } else if (d.kind === "support-resistance") {
      paintSupportResistance(d.p1, false, d.settings);
    } else {
      paintRect(d.t1, d.p1, d.t2, d.p2, false, d.settings);
    }
  }

  const selectedDrawing = drawings.find((drawing) => drawing.id === selectedDrawingId);
  if (selectedDrawing) paintSelectedHandles(selectedDrawing);

  if (draft) {
    if (draft.kind === "trendline") {
      paintTrend(draft.t1, draft.p1, draft.t2, draft.p2, true);
    } else if (draft.kind === "fibonacci") {
      paintFibonacci(draft.t1, draft.p1, draft.t2, draft.p2, true);
    } else if (draft.kind === "support-resistance") {
      paintSupportResistance(draft.p1, true);
    } else {
      paintRect(draft.t1, draft.p1, draft.t2, draft.p2, true);
    }
  }

  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}
