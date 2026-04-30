import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { Trade } from "@/models/Trade";
import { AppError } from "@/lib/errors";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const symbol = url.searchParams.get("symbol")?.trim();
  const strategyId = url.searchParams.get("strategyId")?.trim();
  const paperParam = url.searchParams.get("paper");
  const limitRaw = url.searchParams.get("limit");
  const limit = Math.min(500, Math.max(1, Number.parseInt(limitRaw ?? "100", 10) || 100));

  const q: Record<string, unknown> = { userId: session.sub };
  if (status === "open" || status === "closed") q.status = status;
  if (symbol) q.symbol = symbol;
  if (strategyId) q.strategyId = strategyId;
  if (paperParam === "true") q.paper = true;
  if (paperParam === "false") q.paper = false;

  const list = await Trade.find(q).sort({ updatedAt: -1 }).limit(limit).lean();
  return NextResponse.json({
    trades: list.map((t) => ({
      id: t._id.toString(),
      strategyId: t.strategyId?.toString(),
      symbol: t.symbol,
      side: t.side,
      status: t.status,
      paper: t.paper,
      entryPrice: t.entryPrice,
      exitPrice: t.exitPrice,
      qty: t.qty,
      pnl: t.pnl,
      openedAt: t.openedAt,
      closedAt: t.closedAt,
    })),
  });
});
