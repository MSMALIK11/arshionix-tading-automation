import mongoose, { Schema, type InferSchemaType } from "mongoose";

const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    paperTrading: { type: Boolean, default: true },
    riskProfile: {
      maxRiskPerTradePct: { type: Number, default: 1 },
      dailyLossLimitPct: { type: Number, default: 5 },
      dailyLossUsedPct: { type: Number, default: 0 },
      lastResetDay: { type: String, default: "" },
    },
    webhookSecretHash: { type: String, default: "" },
  },
  { timestamps: true }
);

export type UserDoc = InferSchemaType<typeof UserSchema> & { _id: mongoose.Types.ObjectId };

export const User =
  mongoose.models.User ?? mongoose.model<UserDoc>("User", UserSchema);
