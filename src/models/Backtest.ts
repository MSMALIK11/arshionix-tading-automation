import mongoose, { Schema, type InferSchemaType } from "mongoose";

const BacktestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    strategyId: { type: Schema.Types.ObjectId, ref: "Strategy", required: true },
    status: {
      type: String,
      enum: ["queued", "running", "completed", "failed"],
      default: "queued",
    },
    params: { type: Schema.Types.Mixed },
    result: { type: Schema.Types.Mixed },
    error: { type: String },
  },
  { timestamps: true }
);

export type BacktestDoc = InferSchemaType<typeof BacktestSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Backtest =
  mongoose.models.Backtest ?? mongoose.model<BacktestDoc>("Backtest", BacktestSchema);
