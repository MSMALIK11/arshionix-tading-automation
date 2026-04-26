import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { connectDB } from "@/lib/db/mongoose";
import { AppError } from "@/lib/errors";
import { getDeltaCredentialsForUser } from "@/lib/broker/user-credentials";
import { getPositions } from "@/lib/broker/delta-exchange";

export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  await connectDB();
  const creds = await getDeltaCredentialsForUser(session.sub);
  if (!creds) throw new AppError(400, "No Delta API keys configured", "NO_KEYS");

  const data = await getPositions(creds);
  return NextResponse.json(data);
});
