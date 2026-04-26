import { z } from "zod";

export const tradingViewWebhookDto = z.object({
  userId: z.string().min(1),
  secret: z.string().min(8),
  strategyId: z.string().optional(),
  symbol: z.string().optional(),
  action: z.enum(["buy", "sell", "flat"]).optional(),
  message: z.string().optional(),
});
