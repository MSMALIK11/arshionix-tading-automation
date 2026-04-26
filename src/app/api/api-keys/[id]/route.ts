import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { ApiKey } from "@/models/ApiKey";
import { AppError } from "@/lib/errors";
import mongoose from "mongoose";

type Ctx = { params: { id: string } };

export const DELETE = withErrorHandler(async (req: Request, ctx: Ctx) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  const { id } = ctx.params;
  await connectDB();
  const r = await ApiKey.deleteOne({
    _id: new mongoose.Types.ObjectId(id),
    userId: new mongoose.Types.ObjectId(session.sub),
  });
  if (!r.deletedCount) throw new AppError(404, "Not found", "NOT_FOUND");
  return NextResponse.json({ ok: true });
});
