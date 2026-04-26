import mongoose, { Schema, type InferSchemaType } from "mongoose";

const TradeSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    strategyId: { type: Schema.Types.ObjectId, ref: "Strategy", index: true },
    symbol: { type: String, required: true, index: true },
    side: { type: String, enum: ["long", "short"], required: true },
    status: { type: String, enum: ["open", "closed", "cancelled"], default: "open" },
    paper: { type: Boolean, default: true },
    entryPrice: { type: Number, required: true },
    exitPrice: { type: Number },
    qty: { type: Number, required: true },
    stopLoss: { type: Number },
    takeProfit: { type: Number },
    pnl: { type: Number },
    pnlPct: { type: Number },
    commission: { type: Number },
    openedAt: { type: Date, default: Date.now },
    closedAt: { type: Date },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

TradeSchema.index({ userId: 1, strategyId: 1, symbol: 1, status: 1 });

export type TradeDoc = InferSchemaType<typeof TradeSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Trade =
  mongoose.models.Trade ?? mongoose.model<TradeDoc>("Trade", TradeSchema);
