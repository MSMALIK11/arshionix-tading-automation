import { NextResponse } from "next/server";
import { runBacktestDto } from "@/lib/dto/backtest.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { Backtest } from "@/models/Backtest";
import { Strategy } from "@/models/Strategy";
import { AppError } from "@/lib/errors";
import mongoose from "mongoose";
import { processBacktestJob } from "@/lib/backtest/process-job";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const list = await Backtest.find({ userId: session.sub }).sort({ createdAt: -1 }).limit(50).lean();
  return NextResponse.json({
    backtests: list.map((b) => ({
      id: b._id.toString(),
      strategyId: b.strategyId.toString(),
      status: b.status,
      createdAt: b.createdAt,
      result: b.result,
      error: b.error,
    })),
  });
});

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const parsed = runBacktestDto.parse(await req.json());

  const strat = await Strategy.findOne({
    _id: new mongoose.Types.ObjectId(parsed.strategyId),
    userId: new mongoose.Types.ObjectId(session.sub),
  });
  if (!strat) throw new AppError(404, "Strategy not found", "NOT_FOUND");

  const bt = await Backtest.create({
    userId: new mongoose.Types.ObjectId(session.sub),
    strategyId: strat._id,
    status: "running",
    params: {
      candles: parsed.candles,
      commissionPct: parsed.commissionPct,
      slippagePct: parsed.slippagePct,
      initialEquity: parsed.initialEquity,
      riskPerTradePct: parsed.riskPerTradePct,
    },
  });

  await processBacktestJob(bt._id.toString());

  const fresh = await Backtest.findById(bt._id).lean();
  return NextResponse.json({
    backtest: {
      id: fresh!._id.toString(),
      status: fresh!.status,
      result: fresh!.result,
      error: fresh!.error,
    },
  });
});
