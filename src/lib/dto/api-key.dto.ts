import { z } from "zod";

export const createApiKeyDto = z.object({
  label: z.string().min(1).max(100),
  apiKey: z.string().min(1),
  apiSecret: z.string().min(1),
  provider: z.enum(["delta"]).default("delta"),
});
