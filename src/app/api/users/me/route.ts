import { NextResponse } from "next/server";
import { updateMeDto } from "@/lib/dto/user.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { AppError } from "@/lib/errors";

export const PATCH = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const body = updateMeDto.parse(await req.json());
  const user = await User.findById(session.sub);
  if (!user) throw new AppError(404, "Not found", "NOT_FOUND");

  if (typeof body.paperTrading === "boolean") user.paperTrading = body.paperTrading;
  if (body.riskProfile) {
    user.riskProfile = {
      ...user.riskProfile,
      ...body.riskProfile,
    };
  }
  await user.save();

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
