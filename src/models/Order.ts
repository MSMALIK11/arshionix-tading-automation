import mongoose, { Schema, type InferSchemaType } from "mongoose";

const OrderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tradeId: { type: Schema.Types.ObjectId, ref: "Trade" },
    broker: { type: String, default: "delta" },
    brokerOrderId: { type: String, index: true },
    symbol: { type: String, required: true },
    side: { type: String, enum: ["buy", "sell"], required: true },
    type: { type: String, enum: ["market", "limit"], default: "market" },
    qty: { type: Number, required: true },
    price: { type: Number },
    status: {
      type: String,
      enum: ["pending", "open", "filled", "cancelled", "rejected"],
      default: "pending",
    },
    paper: { type: Boolean, default: true },
    raw: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

export type OrderDoc = InferSchemaType<typeof OrderSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Order =
  mongoose.models.Order ?? mongoose.model<OrderDoc>("Order", OrderSchema);
