import type { SeriesMarker, UTCTimestamp } from "lightweight-charts";
import type { BinanceSpotInterval } from "@/lib/market/binance-public";
import { alignUtcMsToBinanceIntervalOpen } from "@/lib/market/binance-public";

export type PaperTradeChartRow = {
  id: string;
  symbol: string;
  side: "long" | "short";
  status: string;
  paper?: boolean;
  openedAt?: string | Date | null;
  closedAt?: string | Date | null;
};

const BUY_COLOR = "#089981";
const SELL_COLOR = "#f23645";

function mergeOverlappingMarkers(
  markers: SeriesMarker<UTCTimestamp>[]
): SeriesMarker<UTCTimestamp>[] {
  const map = new Map<
    string,
    { marker: SeriesMarker<UTCTimestamp>; labels: string[] }
  >();
  for (const m of markers) {
    const key = `${String(m.time)}|${m.position}|${m.shape}|${m.color}`;
    const label = typeof m.text === "string" && m.text ? m.text : "";
    const cur = map.get(key);
    if (!cur) {
      map.set(key, { marker: { ...m }, labels: label ? [label] : [] });
    } else if (label && !cur.labels.includes(label)) {
      cur.labels.push(label);
    }
  }
  return Array.from(map.values())
    .map(({ marker, labels }) => ({
      ...marker,
      text: labels.length ? labels.join(" · ") : marker.text,
    }))
    .sort((a, b) => Number(a.time) - Number(b.time));
}

/** Map DB trades to candlestick series markers (times aligned to chart interval bars). */
export function paperTradesToSeriesMarkers(
  trades: PaperTradeChartRow[],
  interval: BinanceSpotInterval,
  symbol: string
): SeriesMarker<UTCTimestamp>[] {
  const markers: SeriesMarker<UTCTimestamp>[] = [];

  for (const t of trades) {
    if (t.symbol !== symbol || !t.openedAt) continue;

    const openMs = new Date(t.openedAt).getTime();
    if (!Number.isFinite(openMs)) continue;

    const tOpen = Math.floor(
      alignUtcMsToBinanceIntervalOpen(openMs, interval) / 1000
    ) as UTCTimestamp;

    if (t.side === "long") {
      markers.push({
        id: `${t.id}-entry`,
        time: tOpen,
        position: "belowBar",
        shape: "arrowUp",
        color: BUY_COLOR,
        text: t.paper === false ? "Live long" : "Paper long",
      });
    } else {
      markers.push({
        id: `${t.id}-entry`,
        time: tOpen,
        position: "aboveBar",
        shape: "arrowDown",
        color: SELL_COLOR,
        text: t.paper === false ? "Live short" : "Paper short",
      });
    }

    if (t.status === "closed" && t.closedAt) {
      const closeMs = new Date(t.closedAt).getTime();
      if (!Number.isFinite(closeMs)) continue;

      const tClose = Math.floor(
        alignUtcMsToBinanceIntervalOpen(closeMs, interval) / 1000
      ) as UTCTimestamp;

      if (t.side === "long") {
        markers.push({
          id: `${t.id}-exit`,
          time: tClose,
          position: "aboveBar",
          shape: "arrowDown",
          color: SELL_COLOR,
          text: t.paper === false ? "Live exit" : "Paper exit",
        });
      } else {
        markers.push({
          id: `${t.id}-exit`,
          time: tClose,
          position: "belowBar",
          shape: "arrowUp",
          color: BUY_COLOR,
          text: t.paper === false ? "Live cover" : "Paper cover",
        });
      }
    }
  }

  markers.sort((a, b) => Number(a.time) - Number(b.time));
  return mergeOverlappingMarkers(markers);
}
