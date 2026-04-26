import mongoose, { Schema, type InferSchemaType } from "mongoose";

const StrategySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true },
    description: { type: String },
    definition: { type: Schema.Types.Mixed, required: true },
    source: { type: Schema.Types.Mixed },
    pineScript: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type StrategyDoc = InferSchemaType<typeof StrategySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Strategy =
  mongoose.models.Strategy ?? mongoose.model<StrategyDoc>("Strategy", StrategySchema);
