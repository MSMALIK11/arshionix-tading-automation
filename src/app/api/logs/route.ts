import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { AppLog } from "@/models/AppLog";
import { requireRole } from "@/lib/auth/require-auth";
import mongoose from "mongoose";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  requireRole(session, ["user", "admin"]);
  await connectDB();
  const url = new URL(req.url);
  const take = Math.min(Number(url.searchParams.get("limit") ?? 100), 500);

  const q =
    session!.role === "admin" && url.searchParams.get("all") === "1"
      ? {}
      : { userId: new mongoose.Types.ObjectId(session!.sub) };

  const list = await AppLog.find(q).sort({ createdAt: -1 }).limit(take).lean();

  return NextResponse.json({
    logs: list.map((l) => ({
      id: l._id.toString(),
      level: l.level,
      source: l.source,
      message: l.message,
      meta: l.meta,
      createdAt: l.createdAt,
    })),
  });
});
