import { NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/api/with-error-handler";
import { getSessionFromRequest } from "@/lib/auth/get-session";
import { fetchBinanceSpotLastPrice } from "@/lib/market/binance-public";
import { AppError } from "@/lib/errors";

/** Latest Binance spot price — authenticated so it is not abused as a public proxy. */
export const GET = withErrorHandler(async (req: Request) => {
  const session = await getSessionFromRequest(req);
  if (!session) throw new AppError(401, "Unauthorized", "UNAUTHORIZED");

  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol")?.trim();
  if (!symbol || symbol.length < 4) {
    throw new AppError(400, "Missing or invalid symbol query param", "BAD_SYMBOL");
  }

  const price = await fetchBinanceSpotLastPrice(symbol);
  return NextResponse.json({ symbol: symbol.replace(/[^A-Za-z0-9]/g, "").toUpperCase(), price });
});
