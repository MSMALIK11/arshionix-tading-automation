import { NextResponse } from "next/server";
import { tradingViewWebhookDto } from "@/lib/dto/webhook.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { verifyWebhookSecret } from "@/lib/encryption";
import { AppError } from "@/lib/errors";
import { rateLimitOrThrow } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/http/client-ip";
import { logger } from "@/lib/logger";

/**
 * TradingView alert webhook — JSON body or query params:
 * userId, secret, optional strategyId, symbol, action.
 */
export const POST = withErrorHandler(async (req: Request) => {
  await rateLimitOrThrow(getClientIp(req));
  await connectDB();

  const search = new URL(req.url).searchParams;
  const json = await req.json().catch(() => ({}));
  const merged = {
    ...json,
    userId: json.userId ?? search.get("userId") ?? "",
    secret: json.secret ?? search.get("secret") ?? "",
    strategyId: json.strategyId ?? search.get("strategyId") ?? undefined,
    symbol: json.symbol ?? search.get("symbol") ?? undefined,
    action: json.action ?? search.get("action") ?? undefined,
  };
  const body = tradingViewWebhookDto.parse(merged);

  const user = await User.findById(body.userId);
  if (!user || !user.webhookSecretHash) {
    throw new AppError(401, "Invalid webhook credentials", "WEBHOOK_AUTH");
  }
  if (!verifyWebhookSecret(body.secret, user.webhookSecretHash)) {
    throw new AppError(401, "Invalid webhook credentials", "WEBHOOK_AUTH");
  }

  logger.info("TradingView webhook accepted", {
    userId: body.userId,
    strategyId: body.strategyId,
    action: body.action,
  });

  return NextResponse.json({ ok: true });
});
