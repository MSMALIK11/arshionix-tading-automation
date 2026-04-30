import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { testTradeAlertSettingsDto } from "@/lib/dto/trade-alert-settings.dto";
import { AppError } from "@/lib/errors";
import { sendResendEmail } from "@/lib/alerts/resend";
import { TradeAlertSettings } from "@/models/TradeAlertSettings";

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const body = testTradeAlertSettingsDto.parse(await req.json().catch(() => ({})));

  const settings = await TradeAlertSettings.findOne({ userId: session.sub });
  if (!settings) throw new AppError(400, "Save email alert settings first", "SETTINGS_REQUIRED");
  if (!process.env.RESEND_API_KEY) throw new AppError(400, "Set RESEND_API_KEY in server environment", "CREDENTIALS_REQUIRED");
  if (!settings.senderEmail) throw new AppError(400, "Sender email is required", "SENDER_REQUIRED");

  const recipient = body.recipientEmail ?? settings.recipientEmails[0];
  if (!recipient) throw new AppError(400, "At least one recipient is required", "RECIPIENT_REQUIRED");

  const from = process.env.RESEND_FROM_EMAIL ?? `${settings.senderName || "Arshionix Trading"} <${settings.senderEmail}>`;
  await sendResendEmail({
    from,
    to: [recipient],
    subject: "Arshionix trade alert test",
    html: "<p>Your Resend trade alert configuration is working.</p>",
    text: "Your Resend trade alert configuration is working.",
    replyTo: settings.senderEmail,
  });

  return NextResponse.json({ ok: true });
});
