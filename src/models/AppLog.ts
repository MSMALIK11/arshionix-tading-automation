import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** Runtime logs for dashboard viewer (bounded retention recommended in production). */
const AppLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    level: { type: String, enum: ["info", "warn", "error"], default: "info" },
    source: { type: String, default: "system" },
    message: { type: String, required: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

AppLogSchema.index({ createdAt: -1 });

export type AppLogDoc = InferSchemaType<typeof AppLogSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AppLog =
  mongoose.models.AppLog ?? mongoose.model<AppLogDoc>("AppLog", AppLogSchema);
