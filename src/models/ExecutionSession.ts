import mongoose, { Schema, type InferSchemaType } from "mongoose";

const ExecutionSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    strategyId: { type: Schema.Types.ObjectId, ref: "Strategy", required: true },
    symbol: { type: String, required: true },
    status: { type: String, enum: ["running", "stopped"], default: "running" },
    paper: { type: Boolean, default: true },
  },
  { timestamps: true }
);

ExecutionSessionSchema.index({ userId: 1, strategyId: 1, symbol: 1 }, { unique: true });

export type ExecutionSessionDoc = InferSchemaType<typeof ExecutionSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ExecutionSession =
  mongoose.models.ExecutionSession ??
  mongoose.model<ExecutionSessionDoc>("ExecutionSession", ExecutionSessionSchema);
