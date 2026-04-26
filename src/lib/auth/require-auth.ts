import { AppError } from "@/lib/errors";
import type { JwtPayload } from "@/lib/auth/jwt";

export function requireRole(session: JwtPayload | null, roles: Array<"user" | "admin">): JwtPayload {
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");
  if (!roles.includes(session.role)) throw new AppError(403, "Forbidden", "FORBIDDEN");
  return session;
}
