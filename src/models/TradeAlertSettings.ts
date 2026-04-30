import mongoose, { Schema, type InferSchemaType } from "mongoose";

const TradeAlertSettingsSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    enabled: { type: Boolean, default: false },
    provider: { type: String, enum: ["resend", "sendpulse"], default: "resend" },
    senderName: { type: String, default: "Arshionix Trading" },
    senderEmail: { type: String, default: "" },
    recipientEmails: { type: [String], default: [] },
    alertOnOpen: { type: Boolean, default: true },
    alertOnClose: { type: Boolean, default: true },
    encryptedClientId: { type: String, default: "" },
    encryptedClientSecret: { type: String, default: "" },
    clientIdLastFour: { type: String, default: "" },
  },
  { timestamps: true }
);

export type TradeAlertSettingsDoc = InferSchemaType<typeof TradeAlertSettingsSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const TradeAlertSettings =
  mongoose.models.TradeAlertSettings ??
  mongoose.model<TradeAlertSettingsDoc>("TradeAlertSettings", TradeAlertSettingsSchema);
