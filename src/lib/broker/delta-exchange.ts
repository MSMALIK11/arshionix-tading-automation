import crypto from "crypto";
import { logger } from "@/lib/logger";

const GLOBAL_BASE = "https://api.delta.exchange";
const INDIA_BASE = "https://api.india.delta.exchange";

export type DeltaCredentials = {
  apiKey: string;
  apiSecret: string;
};

function sign(secret: string, message: string): string {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

function deltaErrorMessage(json: unknown, fallback: string): string {
  if (!json || typeof json !== "object" || !("error" in json)) return fallback;
  const error = (json as { error?: unknown }).error;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return `Delta API error: ${String(code)}`;
  }
  return fallback;
}

function getBaseUrls(): string[] {
  const configured = process.env.DELTA_BASE_URL?.trim();
  if (configured) return [configured.replace(/\/$/, "")];
  return [GLOBAL_BASE, INDIA_BASE];
}

function isInvalidApiKey(json: unknown): boolean {
  if (!json || typeof json !== "object" || !("error" in json)) return false;
  const error = (json as { error?: unknown }).error;
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "invalid_api_key");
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

  let lastError = "Delta API request failed";
  const tried: string[] = [];

  for (const base of getBaseUrls()) {
    tried.push(base);
    const url = base + path;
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

    if (res.ok) return json as T;

    logger.warn("Delta API error", { url, status: res.status, json });
    lastError = deltaErrorMessage(
      json,
      res.status === 401
        ? "Delta Unauthorized: check API key Trading permission, IP whitelist, API secret, and DELTA_BASE_URL"
        : res.statusText
    );

    if (!isInvalidApiKey(json)) break;
  }

  throw new Error(`${lastError} (tried: ${tried.join(", ")})`);
}

/** Place market order — product_id is Delta's instrument id string. */
export async function placeOrder(
  creds: DeltaCredentials,
  params: {
    product_id?: number | string;
    product_symbol?: string;
    size: number;
    side: "buy" | "sell";
    order_type: "market_order" | "limit_order";
    limit_price?: string;
  }
) {
  if (params.product_id == null && !params.product_symbol) {
    throw new Error("Either product_id or product_symbol is required");
  }
  const body = {
    ...(params.product_id != null ? { product_id: params.product_id } : {}),
    ...(params.product_symbol ? { product_symbol: params.product_symbol } : {}),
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

export async function getDeltaProductId(symbol: string): Promise<number | null> {
  const safeSymbol = symbol.replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
  for (const base of getBaseUrls()) {
    const res = await fetch(`${base}/v2/products/${encodeURIComponent(safeSymbol)}`, {
      headers: { Accept: "application/json" },
    });
    const json = (await res.json().catch(() => ({}))) as {
      result?: { id?: number | string };
    };
    if (!res.ok) continue;
    const id = Number(json.result?.id);
    if (Number.isFinite(id) && id > 0) return id;
  }
  return null;
}

export async function getDeltaTickerPrice(symbol: string): Promise<{ price: number; productId?: number }> {
  const safeSymbol = symbol.replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
  let lastError = "";

  for (const base of getBaseUrls()) {
    const res = await fetch(`${base}/v2/tickers/${encodeURIComponent(safeSymbol)}`, {
      headers: { Accept: "application/json" },
    });
    const json = (await res.json().catch(() => ({}))) as {
      result?: {
        product_id?: number;
        mark_price?: string | number;
        spot_price?: string | number;
        close?: string | number;
        close_price?: string | number;
        last_price?: string | number;
        price?: string | number;
        quotes?: {
          best_bid?: string | number;
          best_ask?: string | number;
        };
      };
      error?: unknown;
    };
    if (!res.ok) {
      lastError = json.error ? String(json.error) : `Delta ticker ${res.status}`;
      continue;
    }
    const result = json.result;
    const rawPrice =
      result?.mark_price ??
      result?.last_price ??
      result?.spot_price ??
      result?.close ??
      result?.close_price ??
      result?.price ??
      result?.quotes?.best_ask ??
      result?.quotes?.best_bid;
    const price = Number(rawPrice);
    if (!Number.isFinite(price) || price <= 0) {
      lastError = `Delta ticker did not return a valid price for ${safeSymbol}`;
      continue;
    }
    return { price, productId: result?.product_id };
  }

  throw new Error(lastError || `Delta ticker failed for ${safeSymbol}`);
}
