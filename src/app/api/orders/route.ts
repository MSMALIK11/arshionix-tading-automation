import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { Order } from "@/models/Order";
import { AppError } from "@/lib/errors";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const list = await Order.find({ userId: session.sub }).sort({ createdAt: -1 }).limit(100).lean();
  return NextResponse.json({
    orders: list.map((o) => ({
      id: o._id.toString(),
      brokerOrderId: o.brokerOrderId,
      symbol: o.symbol,
      side: o.side,
      status: o.status,
      qty: o.qty,
      paper: o.paper,
      createdAt: o.createdAt,
    })),
  });
});
