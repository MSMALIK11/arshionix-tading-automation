import { connectDB } from "@/lib/db/mongoose";
import { AppLog } from "@/models/AppLog";
import mongoose from "mongoose";

export async function writeAppLog(input: {
  userId?: string;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
  meta?: Record<string, unknown>;
}) {
  await connectDB();
  await AppLog.create({
    userId: input.userId ? new mongoose.Types.ObjectId(input.userId) : undefined,
    level: input.level,
    source: input.source,
    message: input.message,
    meta: input.meta,
  });
}
