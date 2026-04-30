import { NextResponse } from "next/server";
import { createApiKeyDto } from "@/lib/dto/api-key.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { ApiKey } from "@/models/ApiKey";
import { encryptSecret } from "@/lib/encryption";
import { AppError } from "@/lib/errors";
import { hasEnvDeltaCredentials } from "@/lib/broker/user-credentials";
import mongoose from "mongoose";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const list = await ApiKey.find({ userId: session.sub }).sort({ createdAt: -1 }).lean();
  const envDeltaKey = hasEnvDeltaCredentials()
    ? [
        {
          id: "env-delta",
          label: "Delta env",
          provider: "delta",
          lastFour: process.env.DELTA_API_KEY?.slice(-4),
          source: "env",
        },
      ]
    : [];
  return NextResponse.json({
    keys: [
      ...envDeltaKey,
      ...list.map((k) => ({
        id: k._id.toString(),
        label: k.label,
        provider: k.provider,
        lastFour: k.lastFour,
        createdAt: k.createdAt,
        source: "database",
      })),
    ],
  });
});

export const POST = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const body = createApiKeyDto.parse(await req.json());

  const doc = await ApiKey.create({
    userId: new mongoose.Types.ObjectId(session.sub),
    label: body.label,
    provider: body.provider,
    encryptedKey: encryptSecret(body.apiKey),
    encryptedSecret: encryptSecret(body.apiSecret),
    lastFour: body.apiKey.slice(-4),
  });

  return NextResponse.json({
    key: {
      id: doc._id.toString(),
      label: doc.label,
      provider: doc.provider,
      lastFour: doc.lastFour,
    },
  });
});
