import crypto from "crypto";
import { logger } from "@/lib/logger";

const BASE = process.env.DELTA_BASE_URL ?? "https://api.delta.exchange";

export type DeltaCredentials = {
  apiKey: string;
  apiSecret: string;
};

function sign(secret: string, message: string): string {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

async function deltaRequest<T>(
  creds: DeltaCredentials,
  method: string,
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const bodyStr = body && Object.keys(body).length ? JSON.stringify(body) : "";
  const message = method + timestamp + path + bodyStr;
  const sig = sign(creds.apiSecret, message);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "api-key": creds.apiKey,
    timestamp,
    signature: sig,
  };

  const url = BASE + path;
  const res = await fetch(url, {
    method,
    headers,
    body: bodyStr ? bodyStr : undefined,
  });

  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    logger.warn("Delta API error", { url, status: res.status, json });
    throw new Error(typeof json === "object" && json && "error" in json ? String((json as { error?: unknown }).error) : res.statusText);
  }
  return json as T;
}

/** Place market order — product_id is Delta's instrument id string. */
export async function placeOrder(
  creds: DeltaCredentials,
  params: {
    product_id: number | string;
    size: number;
    side: "buy" | "sell";
    order_type: "market_order" | "limit_order";
    limit_price?: string;
  }
) {
  const body = {
    product_id: params.product_id,
    size: params.size,
    side: params.side,
    order_type: params.order_type,
    ...(params.limit_price ? { limit_price: params.limit_price } : {}),
  };
  return deltaRequest<{ success?: boolean; result?: unknown }>(creds, "POST", "/v2/orders", body);
}

export async function cancelOrder(creds: DeltaCredentials, orderId: string | number) {
  return deltaRequest(creds, "DELETE", `/v2/orders/${orderId}`);
}

export async function getPositions(creds: DeltaCredentials) {
  return deltaRequest<{ result?: unknown[] }>(creds, "GET", "/v2/positions/margined");
}
