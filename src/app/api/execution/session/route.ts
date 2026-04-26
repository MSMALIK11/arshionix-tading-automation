import { NextResponse } from "next/server";
import { z } from "zod";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { ExecutionSession } from "@/models/ExecutionSession";
import { Strategy } from "@/models/Strategy";
import { AppError } from "@/lib/errors";
import mongoose from "mongoose";

const bodySchema = z.object({
  strategyId: z.string().min(1),
  symbol: z.string().min(1),
  paper: z.boolean().optional(),
});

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

  const strat = await Strategy.findOne({
    _id: new mongoose.Types.ObjectId(body.strategyId),
    userId: new mongoose.Types.ObjectId(session.sub),
  });
  if (!strat) throw new AppError(404, "Strategy not found", "NOT_FOUND");

  const doc = await ExecutionSession.findOneAndUpdate(
    {
      userId: new mongoose.Types.ObjectId(session.sub),
      strategyId: strat._id,
    },
    {
      $set: {
        symbol: body.symbol,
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
  if (!strategyId) throw new AppError(400, "strategyId required", "BAD_REQUEST");
  await connectDB();
  await ExecutionSession.findOneAndUpdate(
    {
      userId: new mongoose.Types.ObjectId(session.sub),
      strategyId: new mongoose.Types.ObjectId(strategyId),
    },
    { $set: { status: "stopped" } }
  );
  return NextResponse.json({ ok: true });
});
