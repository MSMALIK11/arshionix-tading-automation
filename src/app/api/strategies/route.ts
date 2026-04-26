import { NextResponse } from "next/server";
import { createStrategyDto } from "@/lib/dto/strategy.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { Strategy } from "@/models/Strategy";
import { AppError } from "@/lib/errors";
import mongoose from "mongoose";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const list = await Strategy.find({ userId: session.sub }).sort({ updatedAt: -1 }).lean();
  return NextResponse.json({
    strategies: list.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      description: s.description,
      definition: s.definition,
      source: s.source,
      pineScript: s.pineScript,
      isActive: s.isActive,
      updatedAt: s.updatedAt,
    })),
  });
});

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const body = createStrategyDto.parse(await req.json());
  const doc = await Strategy.create({
    userId: new mongoose.Types.ObjectId(session.sub),
    name: body.name,
    description: body.description,
    definition: body.definition,
    source: body.source,
    pineScript: body.pineScript,
    isActive: body.isActive,
  });
  return NextResponse.json({
    strategy: {
      id: doc._id.toString(),
      name: doc.name,
      description: doc.description,
      definition: doc.definition,
      source: doc.source,
    },
  });
});
