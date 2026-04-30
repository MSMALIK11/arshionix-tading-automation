import { z } from "zod";

const emailDto = z.string().trim().email().max(254);

export const updateTradeAlertSettingsDto = z.object({
  enabled: z.boolean().default(false),
  senderName: z.string().trim().min(1).max(100).default("Arshionix Trading"),
  senderEmail: emailDto.or(z.literal("")).default(""),
  recipientEmails: z.array(emailDto).max(10).default([]),
  alertOnOpen: z.boolean().default(true),
  alertOnClose: z.boolean().default(true),
  clientId: z.string().trim().min(1).max(500).optional().or(z.literal("")),
  clientSecret: z.string().trim().min(1).max(500).optional().or(z.literal("")),
});

export const testTradeAlertSettingsDto = z.object({
  recipientEmail: emailDto.optional(),
});

export type UpdateTradeAlertSettingsInput = z.infer<typeof updateTradeAlertSettingsDto>;
