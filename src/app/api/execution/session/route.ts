import { NextResponse } from "next/server";
import { z } from "zod";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { ExecutionSession } from "@/models/ExecutionSession";
import { Strategy } from "@/models/Strategy";
import { AppError } from "@/lib/errors";
import { getDeltaTickerPrice } from "@/lib/broker/delta-exchange";
import { placeDeltaMarketOrderForUser } from "@/lib/broker/delta-orders";
import { writeAppLog } from "@/lib/logging/app-log";
import mongoose from "mongoose";

const bodySchema = z.object({
  action: z.enum(["start", "market_order"]).optional(),
  order_type: z.enum(["market_order"]).optional(),
  strategyId: z.string().min(1).optional(),
  symbol: z.string().min(1),
  paper: z.boolean().optional(),
  side: z.enum(["buy", "sell"]).optional(),
  size: z.number().positive().optional(),
});

function normalizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
}

async function ensureExecutionSessionIndexes() {
  try {
    const indexes = await ExecutionSession.collection.indexes();
    if (indexes.some((idx) => idx.name === "userId_1_strategyId_1")) {
      await ExecutionSession.collection.dropIndex("userId_1_strategyId_1");
    }
  } catch {
    // best-effort migration for old unique index
  }
}

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const list = await ExecutionSession.find({ userId: session.sub }).lean();
  return NextResponse.json({
    sessions: list.map((s) => ({
      id: s._id.toString(),
      strategyId: s.strategyId.toString(),
      symbol: s.symbol,
      status: s.status,
      paper: s.paper,
      updatedAt: s.updatedAt,
    })),
  });
});

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const body = bodySchema.parse(await req.json());
  const symbol = normalizeSymbol(body.symbol);

  if (body.order_type === "market_order" || body.action === "market_order") {
    const side = body.side ?? "buy";
    const size = body.size ?? 1;
    if (!Number.isInteger(size)) {
      throw new AppError(
        400,
        "Delta market order size must be a whole number of contracts (e.g. 1, 2, 3).",
        "ORDER_SIZE_INVALID"
      );
    }
    if (size < 1) {
      throw new AppError(400, "Delta market order size must be at least 1 contract.", "ORDER_SIZE_INVALID");
    }
    const maxSize = Number(process.env.DELTA_TEST_ORDER_MAX_SIZE ?? 1);
    if (size > maxSize) {
      throw new AppError(400, `Market order size cannot exceed ${maxSize}`, "ORDER_SIZE_TOO_LARGE");
    }

    const ticker = await getDeltaTickerPrice(symbol).catch(() => null);
    let placed: Awaited<ReturnType<typeof placeDeltaMarketOrderForUser>>;
    try {
      placed = await placeDeltaMarketOrderForUser({
        userId: session.sub,
        symbol,
        side,
        qty: size,
        price: ticker?.price,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Delta order failed";
      throw new AppError(400, message, "DELTA_ORDER_FAILED");
    }
    if (!placed.ok) {
      throw new AppError(400, "No Delta API keys or product id configured", "NO_KEYS_OR_PRODUCT_ID");
    }

    await writeAppLog({
      userId: session.sub,
      level: "info",
      source: "execution",
      message: "Manual market order placed from automation",
      meta: {
        orderId: placed.order._id.toString(),
        brokerOrderId: placed.brokerId,
        symbol: placed.symbol ?? symbol,
        productId: placed.productId,
        side,
        size,
      },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      order: {
        id: placed.order._id.toString(),
        brokerOrderId: placed.brokerId,
        symbol: placed.symbol ?? symbol,
        side,
        size,
        price: ticker?.price,
        productId: placed.productId,
        status: placed.order.status,
      },
    });
  }

  if (!body.strategyId) {
    throw new AppError(400, "strategyId required", "BAD_REQUEST");
  }
  await ensureExecutionSessionIndexes();

  const strat = await Strategy.findOne({
    _id: new mongoose.Types.ObjectId(body.strategyId),
    userId: new mongoose.Types.ObjectId(session.sub),
  });
  if (!strat) throw new AppError(404, "Strategy not found", "NOT_FOUND");

  const doc = await ExecutionSession.findOneAndUpdate(
    {
      userId: new mongoose.Types.ObjectId(session.sub),
      strategyId: strat._id,
      symbol,
    },
    {
      $set: {
        status: "running",
        paper: body.paper ?? true,
      },
    },
    { upsert: true, new: true }
  );

  return NextResponse.json({
    session: {
      id: doc!._id.toString(),
      strategyId: doc!.strategyId.toString(),
      symbol: doc!.symbol,
      status: doc!.status,
      paper: doc!.paper,
    },
  });
});

export const DELETE = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  const url = new URL(req.url);
  const strategyId = url.searchParams.get("strategyId");
  const symbol = url.searchParams.get("symbol");
  if (!strategyId) throw new AppError(400, "strategyId required", "BAD_REQUEST");
  await connectDB();
  const normalizedSymbol = symbol ? normalizeSymbol(symbol) : null;
  await ExecutionSession.updateMany(
    {
      userId: new mongoose.Types.ObjectId(session.sub),
      strategyId: new mongoose.Types.ObjectId(strategyId),
      ...(normalizedSymbol ? { symbol: normalizedSymbol } : {}),
    },
    { $set: { status: "stopped" } }
  );
  return NextResponse.json({ ok: true });
});
