# Algo Trading Cloud

SaaS-style scaffold: **Next.js 14 (App Router) + TypeScript + Tailwind + MongoDB + Socket.io**, with auth, strategies, synchronous backtests, execution on ticks from the same Node process, Delta Exchange helpers, risk rules, and webhooks.

No Redis/BullMQ — rate limits are in-memory; backtests run in the API request; demo price ticks drive Socket.io clients and **`processPriceTick`** in `server.ts` for paper/live trades.

## Features

- **Auth**: Register/login with bcrypt, JWT in httpOnly cookie + Bearer support, roles `user` | `admin`.
- **API keys**: AES-256-GCM encrypted at rest (`ENCRYPTION_KEY`).
- **Charts**: [lightweight-charts](https://github.com/tradingview/lightweight-charts) + Socket.io ticks from `server.ts`.
- **Strategies**: Rule-based JSON (RSI cross, MA cross); optional Pine-like text stored for roadmap.
- **Backtests**: Candle-by-candle engine (`src/lib/backtest/process-job.ts` from POST handler).
- **Live ticks / execution**: `server.ts` emits demo BTC ticks every 2s and calls **`processPriceTick`** — 1m candle aggregation, entry on bar close, SL/TP checks every tick (`src/lib/execution/`).
- **Broker**: Delta REST helpers + `GET /api/broker/positions`.
- **Webhooks**: `POST /api/webhooks/tradingview`.
- **Dashboard**: Overview, charts, strategies, backtests, trades, logs, settings.

## Folder layout

```
algo-trading-saas/
├── server.ts                 # Next + Socket.io + tick → execution
├── examples/
├── src/
│   ├── app/api/
│   ├── lib/backtest/process-job.ts
│   ├── lib/execution/
│   ├── models/
│   └── ...
└── README.md
```

## Prerequisites

- Node 20+
- MongoDB (Atlas or local)

## Setup

1. `cp .env.example .env.local` — set **`MONGODB_URI`**, **`JWT_SECRET`** (≥16 chars), **`ENCRYPTION_KEY`** (≥32 chars).

2. `npm install && npm run build`

3. `npm run dev` — single process (API + Socket.io).

4. Open `http://localhost:3000`, register, use **Dashboard**.

### Live execution (demo feed)

1. Strategy `definition.symbol`: **BTCUSDT** (matches demo ticker).
2. `POST /api/execution/session` with `strategyId` + `symbol: BTCUSDT`.

Paper trades when **`user.paperTrading`** or session defaults to paper; live Delta orders only when both allow live and credentials + product id env are set.

### Production notes

- `npm run build` && `npm start`.
- Rotate `JWT_SECRET` / `ENCRYPTION_KEY` for ciphertext migration.
- Delta signing must match current API docs.

## API quick reference

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/auth/register` | User + session |
| POST | `/api/backtests` | Runs backtest in-process |
| POST | `/api/webhooks/tradingview` | TradingView alerts |

## License

MIT — audit before production trading.
