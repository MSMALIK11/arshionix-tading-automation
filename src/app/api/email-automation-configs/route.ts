import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { AppError } from "@/lib/errors";
import { EmailAutomationConfig } from "@/models/EmailAutomationConfig";
import { Strategy } from "@/models/Strategy";

const configDto = z.object({
  name: z.string().trim().min(2).max(80),
  strategyId: z.string().min(1),
  symbols: z.array(z.string().trim().min(1)).min(1).max(20),
  recipientEmails: z.array(z.string().trim().email().max(254)).max(20).default([]),
  alertOnOpen: z.boolean().default(true),
  alertOnClose: z.boolean().default(true),
  enabled: z.boolean().default(true),
});

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();

  const list = await EmailAutomationConfig.find({ userId: session.sub }).sort({ updatedAt: -1 }).lean();
  return NextResponse.json({
    configs: list.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      strategyId: item.strategyId.toString(),
      strategyName: item.strategyName,
      symbols: item.symbols ?? [],
      recipientEmails: item.recipientEmails ?? [],
      alertOnOpen: item.alertOnOpen,
      alertOnClose: item.alertOnClose,
      enabled: item.enabled,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })),
  });
});

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();

  const body = configDto.parse(await req.json());
  const strategy = await Strategy.findOne({
    _id: new mongoose.Types.ObjectId(body.strategyId),
    userId: new mongoose.Types.ObjectId(session.sub),
  })
    .select("name")
    .lean();
  if (!strategy) throw new AppError(404, "Strategy not found", "NOT_FOUND");

  const doc = await EmailAutomationConfig.create({
    userId: new mongoose.Types.ObjectId(session.sub),
    name: body.name,
    strategyId: new mongoose.Types.ObjectId(body.strategyId),
    strategyName: strategy.name,
    symbols: body.symbols.map((value) => value.toUpperCase()),
    recipientEmails: body.recipientEmails,
    alertOnOpen: body.alertOnOpen,
    alertOnClose: body.alertOnClose,
    enabled: body.enabled,
  });

  return NextResponse.json({
    config: {
      id: doc._id.toString(),
      name: doc.name,
      strategyId: doc.strategyId.toString(),
      strategyName: doc.strategyName,
      symbols: doc.symbols,
      recipientEmails: doc.recipientEmails,
      alertOnOpen: doc.alertOnOpen,
      alertOnClose: doc.alertOnClose,
      enabled: doc.enabled,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    },
  });
});
