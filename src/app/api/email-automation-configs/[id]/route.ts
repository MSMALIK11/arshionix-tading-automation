import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { AppError } from "@/lib/errors";
import { EmailAutomationConfig } from "@/models/EmailAutomationConfig";

const updateDto = z.object({
  enabled: z.boolean(),
});

export const PATCH = withErrorHandler(
  async (req: Request, context: { params: { id: string } }) => {
    const session = await getSessionFromRequest(req);
    if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
    await connectDB();

    const id = context.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError(400, "Invalid config id", "BAD_REQUEST");
    }
    const body = updateDto.parse(await req.json());

    const doc = await EmailAutomationConfig.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(id),
        userId: new mongoose.Types.ObjectId(session.sub),
      },
      { $set: { enabled: body.enabled } },
      { new: true }
    ).lean();

    if (!doc) throw new AppError(404, "Email automation config not found", "NOT_FOUND");

    return NextResponse.json({
      config: {
        id: doc._id.toString(),
        enabled: doc.enabled,
        updatedAt: doc.updatedAt,
      },
    });
  }
);

export const DELETE = withErrorHandler(
  async (_req: Request, context: { params: { id: string } }) => {
    const session = await getSessionFromRequest(_req);
    if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
    await connectDB();

    const id = context.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError(400, "Invalid config id", "BAD_REQUEST");
    }

    const deleted = await EmailAutomationConfig.findOneAndDelete({
      _id: new mongoose.Types.ObjectId(id),
      userId: new mongoose.Types.ObjectId(session.sub),
    }).lean();

    if (!deleted) throw new AppError(404, "Email automation config not found", "NOT_FOUND");
    return NextResponse.json({ ok: true });
  }
);
