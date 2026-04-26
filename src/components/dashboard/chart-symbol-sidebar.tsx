"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { formatWatchlistLabel } from "@/lib/constants/chart-watchlist";
import { fetchBinance24hrTicker, type Binance24hrTicker } from "@/lib/market/binance-public";

type Props = {
  symbols: readonly string[];
  selected: string;
  onSelect: (symbol: string) => void;
  onOpenSearch?: () => void;
  onRemoveSymbol?: (symbol: string) => void;
};

function fmtPrice(n: number): string {
  if (n >= 1000) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return n.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

function fmtSigned(n: number, maxFrac: number): string {
  const sign = n >= 0 ? "+" : "";
  return sign + n.toFixed(maxFrac);
}

export function ChartSymbolSidebar({ symbols, selected, onSelect, onOpenSearch, onRemoveSymbol }: Props) {
  const [rows, setRows] = useState<Record<string, Binance24hrTicker | null>>({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const entries = await Promise.all(
        symbols.map(async (sym) => {
          const t = await fetchBinance24hrTicker(sym).catch(() => null);
          return [sym, t] as const;
        })
      );
      if (cancelled) return;
      setRows(Object.fromEntries(entries));
    }
    void load();
    const id = setInterval(load, 12_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [symbols]);

  return (
    <aside className="flex h-full min-h-0 w-full shrink-0 flex-col bg-white md:w-[312px] md:max-w-[min(312px,100%)]">
      <div className="flex items-center justify-between gap-2 border-b border-[#e0e3eb] bg-[#f9f9f9] px-3 py-2">
        <h2 className="text-[13px] font-semibold leading-none text-[#131722]">Watchlist</h2>
        <button
          type="button"
          onClick={onOpenSearch}
          className="rounded-full border border-[#bfdbfe] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1d4ed8] shadow-sm transition-colors hover:bg-[#eff6ff]"
        >
          + Symbol
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto md:max-h-none">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e0e3eb]">
            <tr className="border-b border-[#e0e3eb] bg-[#fafafa] text-[11px] font-semibold uppercase tracking-wide text-[#787b86]">
              <th className="py-2 pl-3 pr-2 font-medium">Symbol</th>
              <th className="px-2 py-2 text-right font-medium tabular-nums">Last</th>
              <th className="hidden px-2 py-2 text-right font-medium tabular-nums sm:table-cell">Chg</th>
              <th className="py-2 pr-3 pl-2 text-right font-medium tabular-nums">Chg%</th>
            </tr>
          </thead>
          <tbody className="text-[#131722]">
            {symbols.map((sym) => {
              const t = rows[sym];
              const active = sym === selected;
              const pct = t?.priceChangePercent ?? null;
              const positive = pct != null ? pct >= 0 : null;
              return (
                <tr
                  key={sym}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(sym)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(sym);
                    }
                  }}
                  className={cn(
                    "group cursor-pointer border-b border-[#f0f3fa] transition-colors",
                    active && "bg-[#f0f3fa] shadow-[inset_3px_0_0_0_#2962ff]",
                    !active && "bg-white hover:bg-[#f7f9fc]"
                  )}
                >
                  <td className="py-2 pl-3 font-semibold tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span>{formatWatchlistLabel(sym)}</span>
                      {onRemoveSymbol && symbols.length > 1 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveSymbol(sym);
                          }}
                          className="rounded-full px-1 text-[#b8bdc7] opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                          aria-label={`Remove ${formatWatchlistLabel(sym)} from watchlist`}
                          title="Remove from watchlist"
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{t ? fmtPrice(t.lastPrice) : "—"}</td>
                  <td
                    className={cn(
                      "hidden px-2 py-2 text-right tabular-nums sm:table-cell",
                      positive === true && "text-[#089981]",
                      positive === false && "text-[#f23645]",
                      positive === null && "text-[#787b86]"
                    )}
                  >
                    {t ? fmtSigned(t.priceChange, 2) : "—"}
                  </td>
                  <td
                    className={cn(
                      "py-2 pr-3 pl-2 text-right tabular-nums",
                      positive === true && "text-[#089981]",
                      positive === false && "text-[#f23645]",
                      positive === null && "text-[#787b86]"
                    )}
                  >
                    {t ? `${fmtSigned(t.priceChangePercent, 2)}%` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </aside>
  );
}
