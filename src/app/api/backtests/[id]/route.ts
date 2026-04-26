import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { Backtest } from "@/models/Backtest";
import { AppError } from "@/lib/errors";
import mongoose from "mongoose";

type Ctx = { params: { id: string } };

export const GET = withErrorHandler(async (req: Request, ctx: Ctx) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  const { id } = ctx.params;
  await connectDB();
  const bt = await Backtest.findOne({
    _id: new mongoose.Types.ObjectId(id),
    userId: new mongoose.Types.ObjectId(session.sub),
  }).lean();
  if (!bt) throw new AppError(404, "Not found", "NOT_FOUND");
  return NextResponse.json({
    backtest: {
      id: bt._id.toString(),
      strategyId: bt.strategyId.toString(),
      status: bt.status,
      params: bt.params,
      result: bt.result,
      error: bt.error,
      createdAt: bt.createdAt,
    },
  });
});
