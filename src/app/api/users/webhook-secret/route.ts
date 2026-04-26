import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { hashWebhookSecret } from "@/lib/encryption";
import { AppError } from "@/lib/errors";

/** Issue a new TradingView webhook secret (shown once). Store hash only. */
export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const user = await User.findById(session.sub);
  if (!user) throw new AppError(404, "Not found", "NOT_FOUND");

  const plain = nanoid(32);
  user.webhookSecretHash = hashWebhookSecret(plain);
  await user.save();

  return NextResponse.json({
    secret: plain,
    hint: "Use ?secret=<value> or JSON body secret when configuring TradingView alerts.",
  });
});
