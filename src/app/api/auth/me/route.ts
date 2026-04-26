import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { AppError } from "@/lib/errors";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const user = await User.findById(session.sub).lean();
  if (!user) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  return NextResponse.json({
    user: {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
      paperTrading: user.paperTrading,
      riskProfile: user.riskProfile,
    },
  });
});
