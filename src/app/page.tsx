import Link from "next/link";
import { Button } from "@/components/ui/button";
import { MarketingFooter } from "@/components/layout/marketing-footer";
import { MarketingHeader } from "@/components/layout/marketing-header";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-muted">
      <MarketingHeader />

      <section className="border-b border-border bg-background">
        <div className="mx-auto max-w-6xl px-4 py-16 md:px-6 md:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Algo Rooms
          </p>
          <h1 className="mt-4 max-w-3xl text-balance text-4xl font-bold tracking-tight text-foreground md:text-5xl">
            Build strategies, run backtests, and trade — in one workspace.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            Same stack pattern as modern trading-room SaaS: Next.js API, MongoDB, live charts, encrypted
            keys, and rule-based automation you can evolve toward full automation.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/register">
              <Button size="lg">Create account</Button>
            </Link>
            <Link href="/login">
              <Button variant="outline" size="lg">
                Sign in
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-4 py-16 md:px-6 md:py-20">
        <h2 className="text-center text-2xl font-bold text-foreground">Features</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-muted-foreground">
          Everything you need to iterate from idea to paper and live execution.
        </p>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            ["Live charts", "Binance spot OHLC with WebSocket — real candles, same aggregation style as major terminals."],
            ["Backtests", "Candle engine with SL/TP, fees, slippage, equity curve and standard metrics."],
            ["Risk & keys", "Per-trade risk, daily caps, AES-GCM encrypted broker credentials."],
          ].map(([title, desc]) => (
            <div
              key={title}
              className="rounded-xl border border-border bg-background p-6 shadow-card transition-shadow hover:shadow-md"
            >
              <h3 className="font-semibold text-foreground">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}
