import { NextResponse } from "next/server";
import { registerDto } from "@/lib/dto/auth.dto";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { connectDB } from "@/lib/db/mongoose";
import { User } from "@/models/User";
import { hashPassword } from "@/lib/auth/password";
import { signAccessToken } from "@/lib/auth/jwt";
import { AppError } from "@/lib/errors";
import { rateLimitOrThrow } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/http/client-ip";
import { sessionCookieName } from "@/lib/auth/get-session";

export const POST = withErrorHandler(async (req: Request) => {
  await rateLimitOrThrow(getClientIp(req));
  await connectDB();
  const body = registerDto.parse(await req.json());

  const exists = await User.findOne({ email: body.email.toLowerCase() });
  if (exists) throw new AppError(409, "Email already registered", "DUPLICATE_EMAIL");

  const passwordHash = await hashPassword(body.password);
  const user = await User.create({
    email: body.email.toLowerCase(),
    passwordHash,
    role: "user",
  });

  const token = signAccessToken({
    sub: user._id.toString(),
    email: user.email,
    role: user.role as "user" | "admin",
  });

  const res = NextResponse.json({
    user: { id: user._id.toString(), email: user.email, role: user.role },
    token,
  });
  res.cookies.set(sessionCookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
});
