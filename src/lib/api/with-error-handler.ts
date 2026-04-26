import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { isAppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

type RouteCtx = { params?: Record<string, string | string[]> };

function serializeErr(e: unknown): { message: string; stack?: string; name?: string } {
  if (e instanceof Error) {
    return { message: e.message, stack: e.stack, name: e.name };
  }
  try {
    return { message: JSON.stringify(e), name: typeof e };
  } catch {
    return { message: String(e), name: typeof e };
  }
}

/** Map common misconfiguration to actionable HTTP responses (errors still logged in full). */
function maybeConfigResponse(e: unknown): Response | null {
  const msg = e instanceof Error ? e.message : String(e);
  const dev = process.env.NODE_ENV !== "production";

  if (msg.includes("MONGODB_URI is not set")) {
    return NextResponse.json(
      {
        error: "Server misconfiguration",
        hint: "Create a .env file from .env.example and set MONGODB_URI.",
      },
      { status: 503 }
    );
  }
  if (msg.includes("JWT_SECRET must be set")) {
    return NextResponse.json(
      {
        error: "Server misconfiguration",
        hint: "Set JWT_SECRET in .env (at least 16 characters).",
      },
      { status: 503 }
    );
  }
  if (
    msg.includes("MongooseServerSelectionError") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ENOTFOUND") ||
    e instanceof Error &&
      (e.name === "MongoServerSelectionError" || e.name === "MongoNetworkError")
  ) {
    return NextResponse.json(
      {
        error: "Cannot reach MongoDB",
        ...(dev ? { details: msg } : {}),
      },
      { status: 503 }
    );
  }

  return null;
}

export function withErrorHandler<T extends RouteCtx | undefined>(
  handler: (req: Request, ctx: T) => Promise<Response>
) {
  return async (req: Request, ctx: T): Promise<Response> => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      if (
        typeof e === "object" &&
        e !== null &&
        "digest" in e &&
        (e as { digest?: string }).digest === "DYNAMIC_SERVER_USAGE"
      ) {
        throw e;
      }
      if (e instanceof ZodError) {
        return NextResponse.json(
          { error: "Validation failed", details: e.flatten() },
          { status: 400 }
        );
      }
      if (isAppError(e)) {
        return NextResponse.json(
          { error: e.message, code: e.code },
          { status: e.statusCode }
        );
      }
      const serialized = serializeErr(e);
      logger.error("Unhandled API error", serialized);

      const mapped = maybeConfigResponse(e);
      if (mapped) return mapped;

      return NextResponse.json(
        {
          error: "Internal server error",
          ...(process.env.NODE_ENV !== "production" ? { details: serialized.message } : {}),
        },
        { status: 500 }
      );
    }
  };
}
