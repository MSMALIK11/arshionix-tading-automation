import mongoose from "mongoose";
import { getDeltaCredentialsForUser } from "@/lib/broker/user-credentials";
import { getDeltaProductId, placeOrder } from "@/lib/broker/delta-exchange";
import { Order } from "@/models/Order";

export type DeltaOrderSide = "buy" | "sell";

function getDeltaSymbolCandidates(symbol: string): string[] {
  const normalized = symbol.toUpperCase();
  const candidates = [normalized];
  if (normalized.endsWith("USDT")) {
    candidates.push(normalized.slice(0, -4) + "USD");
  }
  return candidates.filter((candidate, idx) => candidates.indexOf(candidate) === idx);
}

export function resolveDeltaProductId(symbol: string): number | null {
  const normalized = symbol.toUpperCase();
  const raw = process.env.DELTA_PRODUCT_MAP_JSON;
  if (raw) {
    try {
      const map = JSON.parse(raw) as Record<string, number>;
      if (map[normalized] != null) return Number(map[normalized]);
    } catch {
      /* invalid env JSON is handled as missing mapping */
    }
  }
  const fallback = process.env.DELTA_FALLBACK_PRODUCT_ID;
  return fallback ? Number(fallback) : null;
}

function brokerOrderId(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object" || !("result" in raw)) return undefined;
  const result = (raw as { result?: unknown }).result;
  if (!result || typeof result !== "object" || !("id" in result)) return undefined;
  const id = (result as { id?: unknown }).id;
  return id == null ? undefined : String(id);
}

export async function placeDeltaMarketOrderForUser(input: {
  userId: string | mongoose.Types.ObjectId;
  tradeId?: mongoose.Types.ObjectId;
  symbol: string;
  side: DeltaOrderSide;
  qty: number;
  price?: number;
}) {
  const userId = input.userId.toString();
  if (!Number.isInteger(input.qty) || input.qty < 1) {
    throw new Error("Delta order size must be a whole number of contracts");
  }
  const symbolCandidates = getDeltaSymbolCandidates(input.symbol);
  const symbol = symbolCandidates[0];
  const creds = await getDeltaCredentialsForUser(userId);
  let resolvedSymbol = symbol;
  let productId: number | null = null;
  for (const candidate of symbolCandidates) {
    const candidateProductId = (await getDeltaProductId(candidate)) ?? resolveDeltaProductId(candidate);
    if (candidateProductId != null) {
      resolvedSymbol = candidate;
      productId = candidateProductId;
      break;
    }
  }
  if (!creds) {
    return { ok: false as const, reason: "missing_credentials_or_product_id" };
  }

  let raw: Awaited<ReturnType<typeof placeOrder>> | null = null;
  try {
    raw = await placeOrder(creds, {
      ...(productId != null ? { product_id: productId } : { product_symbol: resolvedSymbol }),
      size: input.qty,
      side: input.side,
      order_type: "market_order",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (productId != null && message.includes("invalid_contract")) {
      let fallbackError: unknown = err;
      for (const candidate of symbolCandidates) {
        try {
          raw = await placeOrder(creds, {
            product_symbol: candidate,
            size: input.qty,
            side: input.side,
            order_type: "market_order",
          });
          fallbackError = null;
          resolvedSymbol = candidate;
          break;
        } catch (candidateErr) {
          fallbackError = candidateErr;
        }
      }
      if (fallbackError) throw fallbackError;
    } else {
      throw err;
    }
  }
  if (!raw) {
    throw new Error("Delta order failed without response");
  }

  const brokerId = brokerOrderId(raw);
  const order = await Order.create({
    userId: new mongoose.Types.ObjectId(userId),
    tradeId: input.tradeId,
    brokerOrderId: brokerId,
    symbol: resolvedSymbol,
    side: input.side,
    type: "market",
    qty: input.qty,
    price: input.price,
    status: brokerId ? "filled" : "open",
    paper: false,
    raw: raw as Record<string, unknown>,
  });

  return {
    ok: true as const,
    order,
    brokerId,
    productId: productId ?? null,
    symbol: resolvedSymbol,
    raw,
  };
}
