import { NextResponse } from "next/server";
import { updateStrategyDto } from "@/lib/dto/strategy.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { Strategy } from "@/models/Strategy";
import { AppError } from "@/lib/errors";
import mongoose from "mongoose";

type Ctx = { params: { id: string } };

export const GET = withErrorHandler(async (req: Request, ctx: Ctx) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  const { id } = ctx.params;
  await connectDB();
  const s = await Strategy.findOne({
    _id: new mongoose.Types.ObjectId(id),
    userId: new mongoose.Types.ObjectId(session.sub),
  }).lean();
  if (!s) throw new AppError(404, "Not found", "NOT_FOUND");
  return NextResponse.json({
    strategy: {
      id: s._id.toString(),
      name: s.name,
      description: s.description,
      definition: s.definition,
      source: s.source,
      pineScript: s.pineScript,
      isActive: s.isActive,
    },
  });
});

export const PATCH = withErrorHandler(async (req: Request, ctx: Ctx) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  const { id } = ctx.params;
  await connectDB();
  const body = updateStrategyDto.parse(await req.json());
  const s = await Strategy.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(id), userId: new mongoose.Types.ObjectId(session.sub) },
    { $set: body },
    { new: true }
  );
  if (!s) throw new AppError(404, "Not found", "NOT_FOUND");
  return NextResponse.json({ strategy: { id: s._id.toString(), ...body } });
});

export const DELETE = withErrorHandler(async (req: Request, ctx: Ctx) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  const { id } = ctx.params;
  await connectDB();
  const r = await Strategy.deleteOne({
    _id: new mongoose.Types.ObjectId(id),
    userId: new mongoose.Types.ObjectId(session.sub),
  });
  if (!r.deletedCount) throw new AppError(404, "Not found", "NOT_FOUND");
  return NextResponse.json({ ok: true });
});
