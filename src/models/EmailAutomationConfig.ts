import mongoose, { Schema, type InferSchemaType } from "mongoose";

const EmailAutomationConfigSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    strategyId: { type: Schema.Types.ObjectId, ref: "Strategy", required: true, index: true },
    strategyName: { type: String, required: true, trim: true },
    symbols: { type: [String], default: [] },
    recipientEmails: { type: [String], default: [] },
    alertOnOpen: { type: Boolean, default: true },
    alertOnClose: { type: Boolean, default: true },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

EmailAutomationConfigSchema.index({ userId: 1, name: 1 }, { unique: true });

export type EmailAutomationConfigDoc = InferSchemaType<typeof EmailAutomationConfigSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const EmailAutomationConfig =
  mongoose.models.EmailAutomationConfig ??
  mongoose.model<EmailAutomationConfigDoc>("EmailAutomationConfig", EmailAutomationConfigSchema);
