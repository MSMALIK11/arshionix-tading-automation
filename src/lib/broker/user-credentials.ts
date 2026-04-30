import { ApiKey } from "@/models/ApiKey";
import { decryptSecret } from "@/lib/encryption";
import type { DeltaCredentials } from "@/lib/broker/delta-exchange";
import mongoose from "mongoose";

function getDeltaCredentialsFromEnv(): DeltaCredentials | null {
  const apiKey = process.env.DELTA_API_KEY?.trim();
  const apiSecret = process.env.DELTA_API_SECRET?.trim();
  if (!apiKey || !apiSecret) return null;
  return { apiKey, apiSecret };
}

export function hasEnvDeltaCredentials(): boolean {
  return Boolean(getDeltaCredentialsFromEnv());
}

export async function getDeltaCredentialsForUser(userId: string): Promise<DeltaCredentials | null> {
  const envCreds = getDeltaCredentialsFromEnv();
  if (envCreds) return envCreds;

  const doc = await ApiKey.findOne({
    userId: new mongoose.Types.ObjectId(userId),
    provider: "delta",
  }).sort({ createdAt: -1 });
  if (!doc) return null;
  return {
    apiKey: decryptSecret(doc.encryptedKey),
    apiSecret: decryptSecret(doc.encryptedSecret),
  };
}
