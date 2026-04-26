import { ApiKey } from "@/models/ApiKey";
import { decryptSecret } from "@/lib/encryption";
import type { DeltaCredentials } from "@/lib/broker/delta-exchange";
import mongoose from "mongoose";

export async function getDeltaCredentialsForUser(userId: string): Promise<DeltaCredentials | null> {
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
