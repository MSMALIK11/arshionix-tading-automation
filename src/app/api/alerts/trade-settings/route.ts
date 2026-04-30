import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { updateTradeAlertSettingsDto } from "@/lib/dto/trade-alert-settings.dto";
import { AppError } from "@/lib/errors";
import { TradeAlertSettings } from "@/models/TradeAlertSettings";

function serializeSettings(settings: Awaited<ReturnType<typeof TradeAlertSettings.findOne>>) {
  if (!settings) {
    return {
      enabled: false,
      provider: "resend",
      senderName: "Arshionix Trading",
      senderEmail: "",
      recipientEmails: [],
      alertOnOpen: true,
      alertOnClose: true,
      hasCredentials: Boolean(process.env.RESEND_API_KEY),
      clientIdLastFour: "",
    };
  }

  return {
    enabled: settings.enabled,
    provider: settings.provider,
    senderName: settings.senderName,
    senderEmail: settings.senderEmail,
    recipientEmails: settings.recipientEmails ?? [],
    alertOnOpen: settings.alertOnOpen,
    alertOnClose: settings.alertOnClose,
    hasCredentials: Boolean(process.env.RESEND_API_KEY),
    clientIdLastFour: settings.clientIdLastFour ?? "",
    updatedAt: settings.updatedAt,
  };
}

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const settings = await TradeAlertSettings.findOne({ userId: session.sub });
  return NextResponse.json({ settings: serializeSettings(settings) });
});

export const PUT = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const body = updateTradeAlertSettingsDto.parse(await req.json());

  if (body.enabled) {
    if (!body.senderEmail) throw new AppError(400, "Sender email is required", "SENDER_REQUIRED");
    if (!body.recipientEmails.length) {
      throw new AppError(400, "At least one recipient is required", "RECIPIENT_REQUIRED");
    }
  }

  if (body.enabled && !process.env.RESEND_API_KEY) {
    throw new AppError(400, "RESEND_API_KEY is required in server environment", "CREDENTIALS_REQUIRED");
  }

  const doc = await TradeAlertSettings.findOneAndUpdate(
    { userId: new mongoose.Types.ObjectId(session.sub) },
    {
      $set: {
        enabled: body.enabled,
        provider: "resend",
        senderName: body.senderName,
        senderEmail: body.senderEmail,
        recipientEmails: body.recipientEmails,
        alertOnOpen: body.alertOnOpen,
        alertOnClose: body.alertOnClose,
      },
    },
    { upsert: true, new: true }
  );

  return NextResponse.json({ settings: serializeSettings(doc) });
});
