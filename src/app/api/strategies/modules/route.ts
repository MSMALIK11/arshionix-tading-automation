import { NextResponse } from "next/server";
import "@/lib/strategy-runtime/register-modules";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { listStrategyModules } from "@/lib/strategy-runtime/registry";
import { AppError } from "@/lib/errors";

/** Built-in TS strategy modules (ids + labels for UI). Auth required. */
export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  return NextResponse.json({ modules: listStrategyModules() });
});
