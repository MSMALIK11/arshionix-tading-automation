import { RateLimiterMemory } from "rate-limiter-flexible";
import { AppError } from "@/lib/errors";

const globalLimiter = new RateLimiterMemory({
  points: Number(process.env.RATE_LIMIT_POINTS ?? 120),
  duration: Number(process.env.RATE_LIMIT_WINDOW_SEC ?? 60),
});

export async function rateLimitOrThrow(ip: string): Promise<void> {
  try {
    await globalLimiter.consume(ip, 1);
  } catch {
    throw new AppError(429, "Too many requests", "RATE_LIMIT");
  }
}
