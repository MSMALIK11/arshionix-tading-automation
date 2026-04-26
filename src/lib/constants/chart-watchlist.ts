/** Default spot pairs for the charts watchlist (Binance USDT markets). */
export const CHART_WATCHLIST = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"] as const;

export type ChartSymbolCatalogItem = {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  exchange: string;
  type: "Crypto" | "Metal";
  category: "Major" | "DeFi" | "Layer 1" | "Meme" | "AI" | "Metals" | "Other";
};

export const CHART_SYMBOL_CATALOG: ChartSymbolCatalogItem[] = [
  { symbol: "BTCUSDT", base: "BTC", quote: "USDT", name: "Bitcoin", exchange: "Binance", type: "Crypto", category: "Major" },
  { symbol: "XAUUSD", base: "XAU", quote: "USD", name: "Gold Spot / USD", exchange: "Yahoo Finance", type: "Metal", category: "Metals" },
  { symbol: "ETHUSDT", base: "ETH", quote: "USDT", name: "Ethereum", exchange: "Binance", type: "Crypto", category: "Major" },
  { symbol: "BNBUSDT", base: "BNB", quote: "USDT", name: "BNB", exchange: "Binance", type: "Crypto", category: "Major" },
  { symbol: "SOLUSDT", base: "SOL", quote: "USDT", name: "Solana", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "XRPUSDT", base: "XRP", quote: "USDT", name: "XRP", exchange: "Binance", type: "Crypto", category: "Major" },
  { symbol: "ADAUSDT", base: "ADA", quote: "USDT", name: "Cardano", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "DOGEUSDT", base: "DOGE", quote: "USDT", name: "Dogecoin", exchange: "Binance", type: "Crypto", category: "Meme" },
  { symbol: "AVAXUSDT", base: "AVAX", quote: "USDT", name: "Avalanche", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "LINKUSDT", base: "LINK", quote: "USDT", name: "Chainlink", exchange: "Binance", type: "Crypto", category: "DeFi" },
  { symbol: "DOTUSDT", base: "DOT", quote: "USDT", name: "Polkadot", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "TRXUSDT", base: "TRX", quote: "USDT", name: "TRON", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "MATICUSDT", base: "MATIC", quote: "USDT", name: "Polygon", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "LTCUSDT", base: "LTC", quote: "USDT", name: "Litecoin", exchange: "Binance", type: "Crypto", category: "Major" },
  { symbol: "BCHUSDT", base: "BCH", quote: "USDT", name: "Bitcoin Cash", exchange: "Binance", type: "Crypto", category: "Major" },
  { symbol: "UNIUSDT", base: "UNI", quote: "USDT", name: "Uniswap", exchange: "Binance", type: "Crypto", category: "DeFi" },
  { symbol: "AAVEUSDT", base: "AAVE", quote: "USDT", name: "Aave", exchange: "Binance", type: "Crypto", category: "DeFi" },
  { symbol: "ATOMUSDT", base: "ATOM", quote: "USDT", name: "Cosmos", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "NEARUSDT", base: "NEAR", quote: "USDT", name: "NEAR Protocol", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "APTUSDT", base: "APT", quote: "USDT", name: "Aptos", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "ARBUSDT", base: "ARB", quote: "USDT", name: "Arbitrum", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "OPUSDT", base: "OP", quote: "USDT", name: "Optimism", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "SUIUSDT", base: "SUI", quote: "USDT", name: "Sui", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "FILUSDT", base: "FIL", quote: "USDT", name: "Filecoin", exchange: "Binance", type: "Crypto", category: "Other" },
  { symbol: "INJUSDT", base: "INJ", quote: "USDT", name: "Injective", exchange: "Binance", type: "Crypto", category: "DeFi" },
  { symbol: "SEIUSDT", base: "SEI", quote: "USDT", name: "Sei", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "TIAUSDT", base: "TIA", quote: "USDT", name: "Celestia", exchange: "Binance", type: "Crypto", category: "Layer 1" },
  { symbol: "WIFUSDT", base: "WIF", quote: "USDT", name: "dogwifhat", exchange: "Binance", type: "Crypto", category: "Meme" },
  { symbol: "PEPEUSDT", base: "PEPE", quote: "USDT", name: "Pepe", exchange: "Binance", type: "Crypto", category: "Meme" },
  { symbol: "SHIBUSDT", base: "SHIB", quote: "USDT", name: "Shiba Inu", exchange: "Binance", type: "Crypto", category: "Meme" },
  { symbol: "FETUSDT", base: "FET", quote: "USDT", name: "Artificial Superintelligence Alliance", exchange: "Binance", type: "Crypto", category: "AI" },
  { symbol: "RENDERUSDT", base: "RENDER", quote: "USDT", name: "Render", exchange: "Binance", type: "Crypto", category: "AI" },
  { symbol: "TAOUSDT", base: "TAO", quote: "USDT", name: "Bittensor", exchange: "Binance", type: "Crypto", category: "AI" },
];

export function formatWatchlistLabel(s: string): string {
  if (s === "XAUUSD") return "XAU/USD";
  if (s.endsWith("USDT")) {
    return `${s.slice(0, -4)}/USDT`;
  }
  return s;
}
