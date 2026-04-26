import { z } from "zod";

export const registerDto = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const loginDto = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
