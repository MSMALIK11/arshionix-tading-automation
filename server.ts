/**
 * Custom HTTP server: Next.js + Socket.io for live ticks.
 * Run: `npm run dev` / `npm start`
 *
 * Dev/start run the compiled `.server-run.cjs` (esbuild) so plain `node` loads Next’s
 * webpack chunks — `tsx server.ts` breaks chunk resolution (`Cannot find module './8948.js'`).
 */
import "./load-env";
import { createServer } from "http";
import { parse } from "url";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { logger } from "@/lib/logger";
import { processPriceTick } from "@/lib/execution/process-price-tick";
import { connectDB } from "@/lib/db/mongoose";
import { ExecutionSession } from "@/models/ExecutionSession";
import { getDeltaTickerPrice } from "@/lib/broker/delta-exchange";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT ?? "3000", 10);
/**
 * Bind HTTP/Socket.io only — do NOT pass host into `next({})`.
 * Passing hostname/port into Next breaks dev stylesheet & chunk URLs for many setups (unstyled pages).
 */
const listenHost = process.env.LISTEN_HOST?.trim() || undefined;

const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsed = parse(req.url ?? "", true);
    void handle(req, res, parsed);
  });

  const io = new SocketIOServer(server, {
    path: "/socket.io",
    cors: { origin: dev ? "*" : process.env.APP_ORIGIN ?? false },
  });

  io.on("connection", (socket) => {
    socket.on("subscribe", (symbol: string) => {
      socket.join(`price:${symbol}`);
    });
    socket.on("unsubscribe", (symbol: string) => {
      socket.leave(`price:${symbol}`);
    });
  });

  const DEMO_SYMBOL = "BTCUSDT";
  let demoPrice = 65000;
  setInterval(() => {
    demoPrice *= 1 + (Math.random() - 0.5) * 0.0008;
    const payload = {
      symbol: DEMO_SYMBOL,
      price: demoPrice,
      ts: Date.now(),
    };
    io.to(`price:${DEMO_SYMBOL}`).emit("tick", payload);
    void processPriceTick(DEMO_SYMBOL, demoPrice, payload.ts);
  }, 2000);

  setInterval(() => {
    void (async () => {
      if (process.env.ENABLE_DELTA_MARKET_POLLING === "false") return;
      await connectDB();
      const sessions = await ExecutionSession.find({ status: "running" }).select("symbol").lean();
      const symbols = Array.from(new Set(sessions.map((session) => String(session.symbol).toUpperCase()).filter(Boolean)));
      for (const symbol of symbols) {
        if (symbol === DEMO_SYMBOL) continue;
        try {
          const ticker = await getDeltaTickerPrice(symbol);
          const payload = { symbol, price: ticker.price, ts: Date.now(), productId: ticker.productId };
          io.to(`price:${symbol}`).emit("tick", payload);
          await processPriceTick(symbol, ticker.price, payload.ts);
        } catch (err) {
          logger.warn("Delta market polling failed", { symbol, err });
        }
      }
    })().catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("MONGODB_URI")) logger.warn("Delta market polling loop failed", { err });
    });
  }, Number(process.env.DELTA_MARKET_POLL_MS ?? 5000));

  const listen = () => {
    const hostLabel = listenHost ?? "0.0.0.0 (all interfaces)";
    logger.info(`Server listening on http://localhost:${port} (bind: ${hostLabel})`);
  };

  if (listenHost) {
    server.listen(port, listenHost, listen);
  } else {
    server.listen(port, listen);
  }
});
