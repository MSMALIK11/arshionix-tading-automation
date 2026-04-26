import { NextResponse } from "next/server";
import { z } from "zod";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { AppError } from "@/lib/errors";
import {
  executePaperManualOrder,
  listOpenManualPaperTrades,
} from "@/lib/execution/paper-manual";

const PostBodySchema = z.object({
  symbol: z.string().min(4).max(32),
  side: z.enum(["buy", "sell"]),
  qty: z.number().positive().optional(),
});

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const positions = await listOpenManualPaperTrades(session.sub);
  return NextResponse.json({ positions });
});

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");

  const raw = await req.json().catch(() => ({}));
  const body = PostBodySchema.parse(raw);

  if (body.side === "buy" && body.qty == null) {
    throw new AppError(400, "qty is required for buy orders", "BAD_QTY");
  }

  const result = await executePaperManualOrder({
    userId: session.sub,
    symbol: body.symbol,
    side: body.side,
    ...(body.side === "buy" ? { qty: body.qty! } : {}),
  });

  return NextResponse.json(result);
});
