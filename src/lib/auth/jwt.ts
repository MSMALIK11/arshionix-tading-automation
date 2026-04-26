import jwt from "jsonwebtoken";
import { AppError } from "@/lib/errors";

export type JwtPayload = {
  sub: string;
  email: string;
  role: "user" | "admin";
};

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    throw new Error("JWT_SECRET must be set (min 16 chars)");
  }
  return s;
}

export function signAccessToken(payload: JwtPayload, expiresIn: string = "7d"): string {
  return jwt.sign(payload, secret(), {
    algorithm: "HS256",
    expiresIn,
  } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): JwtPayload {
  try {
    const decoded = jwt.verify(token, secret()) as JwtPayload;
    return decoded;
  } catch {
    throw new AppError(401, "Invalid or expired token", "INVALID_TOKEN");
  }
}
