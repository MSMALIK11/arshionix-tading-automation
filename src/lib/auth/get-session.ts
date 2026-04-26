import { cookies } from "next/headers";
import { verifyAccessToken, type JwtPayload } from "@/lib/auth/jwt";

const COOKIE = "session";

export async function getSessionFromRequest(req: Request): Promise<JwtPayload | null> {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    try {
      return verifyAccessToken(auth.slice(7));
    } catch {
      return null;
    }
  }
  const jar = await cookies();
  const c = jar.get(COOKIE)?.value;
  if (!c) return null;
  try {
    return verifyAccessToken(c);
  } catch {
    return null;
  }
}

export function sessionCookieName(): string {
  return COOKIE;
}
