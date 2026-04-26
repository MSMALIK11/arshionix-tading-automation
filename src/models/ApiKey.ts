import mongoose, { Schema, type InferSchemaType } from "mongoose";

const ApiKeySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    label: { type: String, required: true },
    provider: { type: String, enum: ["delta"], required: true },
    encryptedKey: { type: String, required: true },
    encryptedSecret: { type: String, required: true },
    lastFour: { type: String },
  },
  { timestamps: true }
);

export type ApiKeyDoc = InferSchemaType<typeof ApiKeySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ApiKey =
  mongoose.models.ApiKey ?? mongoose.model<ApiKeyDoc>("ApiKey", ApiKeySchema);
